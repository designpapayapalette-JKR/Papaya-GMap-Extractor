"use strict";

try {
  importScripts("lib/leadScorer.js");
} catch (e) {
  // Ignore error if loaded in non-worker context
}

const K_LEADS = "gm_leads";
const K_STATUS = "gm_status";
const K_QUEUE = "gm_queue";
const K_RUN = "gm_run";
const K_SEEN = "gm_seen";

const DEFAULT_CONFIG = {
  maxResults: 50,
  scrollPause: 800,
  gridSweep: true,
  gridMaxDepth: 1,
  gridMaxSearches: 30,
  startPage: 1,
  pageSize: 20,
  deepDetails: false,
  collectReviews: false,
  maxReviews: 20,
  collectAttributes: true,
  gridResetLimit: 12,
  maxStallRounds: 4,
};

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_RE = /(?<!\d)\+?\(?\d[\d\s().\-/]{6,21}/g;

const SOCIAL_HOSTS = {
  facebook: /(facebook\.com|fb\.com)/i,
  instagram: /instagram\.com/i,
  linkedin: /linkedin\.com/i,
  twitter: /(twitter\.com|x\.com)/i,
  youtube: /youtube\.com/i,
  tiktok: /tiktok\.com/i,
};

const FALSE_POSITIVES = [
  "noreply", "no-reply", "donotreply", "do-not-reply", "example",
  "wixpress", "sentry", "wordpress", "godaddy", "test@", "your@",
  "email@", "name@", "user@", "youremail", "domain.com",
];

const enrichCache = new Map();
let keepAliveTimer = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isUsableEmail(email) {
  const addr = (email || "").trim().toLowerCase();
  if (!addr || addr.includes("..") || addr.includes(" ")) return false;
  const [local, domain] = addr.split("@");
  if (!local || !domain || !domain.includes(".")) return false;
  if (/(png|jpe?g|gif|svg|webp|css|js|ico)$/i.test(local)) return false;
  if (FALSE_POSITIVES.includes(local)) return false;
  if (/\.(png|jpe?g|gif|svg|webp|css|js|ico)(\?|$)/i.test(addr)) return false;
  return true;
}

function normalizeUrl(url) {
  try {
    const u = new URL(url);
    return u.origin + u.pathname.replace(/\/+$/, "") + "/";
  } catch (e) {
    return String(url);
  }
}

function isSocialOnlySite(url) {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    return ["facebook.com", "instagram.com", "linkedin.com", "twitter.com", "x.com", "youtube.com", "tiktok.com"].some(
      (h) => host === h || host.endsWith("." + h)
    );
  } catch (e) {
    return false;
  }
}

function extractEmailsFromHtml(html, baseUrl) {
  const mailtoEmails = [];
  const regexEmails = [];

  for (const m of html.matchAll(/href=["']mailto:([^"'?#]+)/gi)) {
    const addr = m[1].trim();
    if (isUsableEmail(addr) && !mailtoEmails.includes(addr)) mailtoEmails.push(addr);
  }

  for (const raw of html.matchAll(EMAIL_RE)) {
    const addr = raw[0];
    if (!isUsableEmail(addr)) continue;
    if (/\.(png|jpe?g|gif|svg|webp)$/i.test(addr.split("@")[1])) continue;
    if (!mailtoEmails.includes(addr) && !regexEmails.includes(addr)) regexEmails.push(addr);
  }

  let root = "";
  try {
    root = new URL(baseUrl).hostname.replace(/^www\./, "").toLowerCase();
  } catch (e) {}

  const candidates = mailtoEmails.concat(regexEmails);
  const sameDomain = candidates.filter((a) => {
    const d = (a.split("@")[1] || "").toLowerCase().replace(/^www\./, "");
    return root && d.includes(root);
  });
  const rest = candidates.filter((a) => !sameDomain.includes(a));
  return sameDomain.concat(rest).slice(0, 5);
}

function extractPhonesFromHtml(html, baseUrl) {
  const out = [];
  const normalize = (v) => {
    const digits = String(v).replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) return "";
    // tel: hrefs and "+..." strings carry the country code - keep it (E.164)
    if (/^\+/.test(String(v))) return "+" + digits;
    return digits;
  };
  for (const m of html.matchAll(/href=["']tel:([^"'?#]+)/gi)) {
    const v = m[1].trim();
    const clean = normalize(v);
    if (clean && !out.includes(clean)) out.push(clean);
    if (out.length >= 3) return out;
  }
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  for (const m of text.matchAll(PHONE_RE)) {
    const v = m[0].trim();
    const digits = v.replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) continue;
    if (/^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(v)) continue; // date
    if (/^\d{1,3}(\.\d{1,3}){2,3}$/.test(v)) continue; // IP-like
    const core = v.replace(/^\+?\(?/, "").replace(/[\s().\-/]+$/g, "");
    if (!/^\+/.test(v) && !/[^\d]/.test(core) && digits.length < 10) continue; // short contiguous run
    const clean = /^\+/.test(v) ? "+" + digits : digits.replace(/^0+/, "");
    if (out.includes(clean)) continue;
    out.push(clean);
    if (out.length >= 3) break;
  }
  return out.slice(0, 3);
}

function extractSocialFromHtml(html, baseUrl) {
  const out = { facebook: "", instagram: "", linkedin: "", twitter: "", youtube: "", tiktok: "" };
  for (const m of html.matchAll(/href=["']([^"']+)["']/gi)) {
    const href = m[1];
    if (/maps\.google/.test(href)) continue;
    for (const key in SOCIAL_HOSTS) {
      if (out[key]) continue;
      if (SOCIAL_HOSTS[key].test(href)) out[key] = href;
    }
  }
  return out;
}

function extractMeta(html) {
  const grab = (re) => {
    const m = html.match(re);
    return m ? m[1].trim() : "";
  };
  const title = grab(/<title[^>]*>([^<]*)<\/title>/i);
  const description =
    grab(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
    grab(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i);
  const generator =
    grab(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']*)["']/i) ||
    grab(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']generator["']/i);
  return { title, description, generator };
}

function detectTech(html) {
  const s = html.toLowerCase();
  const cmsList = {
    WordPress: /wp-content|wp-includes|wordpress/i,
    WooCommerce: /woocommerce/i,
    Shopify: /cdn\.shopify\.com|shopify/i,
    Wix: /wixstatic\.com|wix\.com/i,
    Squarespace: /static1\.squarespace|squarespace/i,
    Webflow: /webflow/i,
    Joomla: /joomla/i,
    Drupal: /drupal/i,
    Magento: /magento/i,
    PrestaShop: /prestashop/i,
    "Next.js": /__next/i,
  };
  const cms = Object.keys(cmsList).find((k) => cmsList[k].test(s)) || "";
  const analytics = [];
  if (/gtag\(["']js|googletagmanager\.com\/gtag|analytics\.js|google-analytics\.com\/analytics/i.test(s))
    analytics.push("Google Analytics");
  if (/googletagmanager\.com\/gtm/i.test(s)) analytics.push("GTM");
  if (/clarity\.microsoft\.com/i.test(s)) analytics.push("MS Clarity");
  if (/hotjar\.com/i.test(s)) analytics.push("Hotjar");
  if (/matomo/i.test(s)) analytics.push("Matomo");

  const pixels = [];
  if (/fbq\(|connect\.facebook\.net\/en_US\/fbevents/i.test(s)) pixels.push("Meta Pixel");
  if (/snap\.licdn\.com|sc\.linkedin\.com\/px/i.test(s)) pixels.push("LinkedIn Insight");
  if (/analytics\.tiktok|ttq\.load/i.test(s)) pixels.push("TikTok Pixel");
  if (/gtag\(["']event["'],\s*["']conversion["']|google_conversion/i.test(s)) pixels.push("Google Ads Pixel");
  if (/static\.ads-twitter\.com|twq\(/i.test(s)) pixels.push("Twitter Pixel");
  if (/pintrk/i.test(s)) pixels.push("Pinterest Tag");
  if (/js\.hs-scripts\.com|_hsq/i.test(s)) pixels.push("HubSpot");

  return { cms, analytics, pixels };
}

function getContactPageLinks(html, baseUrl) {
  const links = new Set();
  try {
    const base = new URL(baseUrl);
    for (const m of html.matchAll(/href=["']([^"']+)["']/gi)) {
      let u;
      try {
        u = new URL(m[1], base);
      } catch (e) {
        continue;
      }
      if (u.origin !== base.origin) continue;
      const path = (u.pathname + u.search).toLowerCase();
      if (/(contact|about|imprint|team|kontakt|qui-sommes-nous)/i.test(path)) {
        links.add(u.href);
      }
    }
  } catch (e) {}
  return Array.from(links).slice(0, 3);
}

async function fetchWithTimeout(url, timeout = 12000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      credentials: "omit",
      redirect: "follow",
      headers: {
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!res.ok) return "";
    return await res.text();
  } catch (e) {
    return "";
  } finally {
    clearTimeout(t);
  }
}

const EMPTY_ENRICH = {
  emails: [],
  phones: [],
  social: { facebook: "", instagram: "", linkedin: "", twitter: "", youtube: "", tiktok: "" },
  title: "",
  description: "",
  generator: "",
  cms: "",
  analytics: [],
  pixels: [],
  businessAge: 0,
  estYear: 0,
  contactPageUrl: "",
};

async function doEnrich(url) {
  const base = normalizeUrl(url);

  if (isSocialOnlySite(base)) {
    const social = Object.assign({}, EMPTY_ENRICH.social);
    const host = new URL(base).hostname.toLowerCase().replace(/^www\./, "");
    for (const key in SOCIAL_HOSTS) {
      if (SOCIAL_HOSTS[key].test(host)) social[key] = base;
    }
    return Object.assign({}, EMPTY_ENRICH, { social });
  }

  const html = await fetchWithTimeout(base);
  if (!html) return Object.assign({}, EMPTY_ENRICH);

  const meta = extractMeta(html);
  const tech = detectTech(html);
  const ageInfo = typeof parseAgeFromText === "function" ? parseAgeFromText(html + " " + meta.description) : { businessAge: 0, estYear: 0 };

  const result = {
    emails: extractEmailsFromHtml(html, base),
    phones: extractPhonesFromHtml(html, base),
    social: extractSocialFromHtml(html, base),
    title: meta.title,
    description: meta.description,
    generator: meta.generator,
    cms: tech.cms,
    analytics: tech.analytics,
    pixels: tech.pixels,
    businessAge: ageInfo.businessAge,
    estYear: ageInfo.estYear,
    contactPageUrl: "",
  };

  if (result.emails.length < 3 || result.phones.length < 3) {
    const links = getContactPageLinks(html, base);
    for (const link of links.slice(0, 2)) {
      const h = await fetchWithTimeout(link);
      if (!h) continue;
      if (!result.contactPageUrl) result.contactPageUrl = link;
      for (const e of extractEmailsFromHtml(h, link)) {
        if (result.emails.length >= 3) break;
        if (!result.emails.includes(e)) result.emails.push(e);
      }
      for (const p of extractPhonesFromHtml(h, link)) {
        if (result.phones.length >= 3) break;
        if (!result.phones.includes(p)) result.phones.push(p);
      }
      if (result.emails.length >= 3 && result.phones.length >= 3) break;
    }
  }

  if (typeof auditWebsite === "function") {
    result.websiteReview = auditWebsite({
      url: base,
      html: html,
      title: result.title,
      description: result.description,
      cms: result.cms,
      analytics: result.analytics,
      pixels: result.pixels,
      emails: result.emails,
      phones: result.phones,
      social: result.social,
      contactPageUrl: result.contactPageUrl,
    });
  }

  return result;
}

function enrichWebsite(url) {
  if (enrichCache.has(url)) return Promise.resolve(enrichCache.get(url));
  const p = doEnrich(url).catch(() => Object.assign({}, EMPTY_ENRICH));
  enrichCache.set(url, p);
  p.finally(() => {
    if (enrichCache.size > 2000) enrichCache.clear();
  });
  return p;
}

// ---------- storage helpers ----------
function getLeads() {
  return chrome.storage.local.get(K_LEADS).then((d) => d[K_LEADS] || []);
}

function setStatusPatch(patch) {
  return chrome.storage.local.get(K_STATUS).then((d) => {
    const s = d[K_STATUS] || {};
    chrome.storage.local.set({ [K_STATUS]: Object.assign({}, s, patch) });
  });
}

// ---------- enrichment pass ----------
async function runEnrichmentPass(workers) {
  const leads = await getLeads();
  const targets = leads.filter((l) => l.website && !l._enriched);
  const total = targets.length;
  if (!total) {
    await setStatusPatch({ enrich: null });
    return;
  }

  await setStatusPatch({ enrich: { done: 0, total, running: true } });
  keepAliveTimer = keepAliveTimer || setInterval(() => {
    try { chrome.runtime.getPlatformInfo(); } catch (e) {}
  }, 20000);

  let done = 0;
  let idx = 0;
  const pool = Math.min(Math.max(workers || 3, 1), 6);

  async function worker() {
    while (idx < targets.length) {
      const lead = targets[idx++];
      try {
        const enriched = await enrichWebsite(lead.website);
        mergeEnrichment(lead, enriched);
      } catch (e) {}
      lead._enriched = true;
      await mergeLeadInStorage(lead);
      done++;
      if (done % 3 === 0) await setStatusPatch({ enrich: { done, total, running: true } });
    }
  }

  await Promise.all(Array.from({ length: pool }, worker));
  clearInterval(keepAliveTimer);
  keepAliveTimer = null;
  await setStatusPatch({ enrich: { done, total, running: false } });
  try { await chrome.runtime.sendMessage({ action: "enrichDone", done, total }); } catch (e) {}
}

async function saveLeadsWithSegmentation(allLeads, seenArr) {
  const mapsLeads = [];
  const linkedinLeads = [];
  const universalLeads = [];
  const leadsByDomain = {};
  const leadsBySource = {};

  for (const l of allLeads) {
    const src = String(l.leadSource || "").toLowerCase();
    const mapsUrl = String(l.mapsUrl || l.website || "").toLowerCase();
    const tagsStr = Array.isArray(l.tags) ? l.tags.join(" ") : String(l.tags || "");

    const isMaps = src.includes("maps") || mapsUrl.includes("google.com/maps") || tagsStr.includes("Google Maps");
    const isLinkedIn = src.includes("linkedin") || mapsUrl.includes("linkedin.com") || tagsStr.includes("LinkedIn");

    if (isMaps) {
      l.leadSource = "Google Maps";
      l.sourceDomain = l.sourceDomain || "google.com";
      mapsLeads.push(l);
    } else if (isLinkedIn) {
      l.leadSource = "LinkedIn";
      l.sourceDomain = l.sourceDomain || "linkedin.com";
      linkedinLeads.push(l);
    } else {
      l.leadSource = "Universal Web";
      let d = l.sourceDomain;
      if (!d && l.website) {
        try { d = new URL(l.website.startsWith("http") ? l.website : "http://" + l.website).hostname; } catch (e) {}
      }
      l.sourceDomain = d || "web";
      universalLeads.push(l);
    }

    const domainKey = l.sourceDomain || "web";
    if (!leadsByDomain[domainKey]) leadsByDomain[domainKey] = [];
    leadsByDomain[domainKey].push(l);

    const pageUrlKey = l.sourceUrl || l.mapsUrl || l.website;
    if (pageUrlKey) {
      if (!leadsBySource[pageUrlKey]) leadsBySource[pageUrlKey] = [];
      leadsBySource[pageUrlKey].push(l);
    }
  }

  const payload = {
    gm_leads: allLeads,
    gm_leads_maps: mapsLeads,
    gm_leads_linkedin: linkedinLeads,
    gm_leads_universal: universalLeads,
    gm_leads_by_domain: leadsByDomain,
    gm_leads_by_source: leadsBySource,
  };

  if (seenArr) payload[K_SEEN] = seenArr;
  await chrome.storage.local.set(payload);

  // Background Auto-Sync to NeonDB if configured
  try {
    const settings = (await chrome.storage.local.get("gm_settings")).gm_settings || {};
    if (settings.neonAutoSync && settings.neonConnectionString) {
      const client = new NeonDBClient(settings.neonConnectionString);
      client.saveLeadsBatch(allLeads).catch(() => {});
    }
  } catch (e) {}
}

class NeonDBClient {
  constructor(connStr) {
    this.connStr = connStr ? connStr.trim() : "";
    this.parsed = this.parseConnectionString(this.connStr);
  }

  parseConnectionString(str) {
    if (!str) return null;
    try {
      if (str.startsWith("https://")) {
        return { httpUrl: str, connStr: str };
      }
      const u = new URL(str);
      return {
        user: u.username,
        pass: u.password,
        host: u.hostname,
        dbname: u.pathname.replace(/^\//, "") || "neondb",
        httpUrl: `https://${u.hostname}/sql`,
        connStr: str
      };
    } catch (e) {
      return null;
    }
  }

  async query(sql) {
    if (!this.parsed) throw new Error("Invalid NeonDB connection string. Format: postgresql://user:password@ep-name.region.aws.neon.tech/neondb?sslmode=require");

    const headers = {
      "Content-Type": "application/json",
      "Neon-Connection-String": this.parsed.connStr
    };

    const res = await fetch(this.parsed.httpUrl, {
      method: "POST",
      headers: headers,
      body: JSON.stringify({ query: sql })
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`NeonDB HTTP ${res.status}: ${errText || res.statusText}`);
    }

    return await res.json();
  }

  async initSchema() {
    const createSql = `
      CREATE TABLE IF NOT EXISTS leads (
        id SERIAL PRIMARY KEY,
        lead_key TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        lead_source TEXT NOT NULL,
        source_domain TEXT,
        source_url TEXT,
        lead_score INT DEFAULT 0,
        lead_grade VARCHAR(10),
        rating VARCHAR(10),
        reviews VARCHAR(10),
        category TEXT,
        address TEXT,
        phone TEXT,
        email TEXT,
        website TEXT,
        details JSONB,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_leads_created_at ON leads (created_at);
      CREATE INDEX IF NOT EXISTS idx_leads_source ON leads (lead_source);
    `;
    return await this.query(createSql);
  }

  async purgeOlderThanDays(days = 30) {
    const sql = `DELETE FROM leads WHERE created_at < NOW() - INTERVAL '${parseInt(days, 10) || 3} days';`;
    return await this.query(sql);
  }

  escapeStr(str) {
    if (str == null) return "''";
    return "'" + String(str).replace(/'/g, "''") + "'";
  }

  async saveLeadsBatch(leads) {
    if (!leads || !leads.length) return 0;
    let count = 0;
    for (const l of leads) {
      const key = l.placeId || l.mapsUrl || l.website || (l.name + "_" + (l.phone || l.address));
      if (!key) continue;

      const detailsObj = {
        hours: l.hours || "",
        pixels: l.pixels || "",
        cms: l.cms || "",
        analytics: l.analytics || "",
        opportunityFlags: l.opportunityFlags || [],
        social: {
          facebook: l.facebook || "",
          instagram: l.instagram || "",
          linkedin: l.linkedin || ""
        }
      };

      const sql = `
        INSERT INTO leads (lead_key, name, lead_source, source_domain, source_url, lead_score, lead_grade, rating, reviews, category, address, phone, email, website, details, created_at)
        VALUES (
          ${this.escapeStr(key)},
          ${this.escapeStr(l.name || "Lead")},
          ${this.escapeStr(l.leadSource || "Universal Web")},
          ${this.escapeStr(l.sourceDomain || "web")},
          ${this.escapeStr(l.sourceUrl || l.website || "")},
          ${Number(l.leadScore) || 0},
          ${this.escapeStr(l.leadGrade || "D")},
          ${this.escapeStr(String(l.rating || ""))},
          ${this.escapeStr(String(l.reviews || ""))},
          ${this.escapeStr(l.category || "")},
          ${this.escapeStr(l.address || "")},
          ${this.escapeStr(l.phone || "")},
          ${this.escapeStr(l.email || "")},
          ${this.escapeStr(l.website || "")},
          ${this.escapeStr(JSON.stringify(detailsObj))},
          NOW()
        )
        ON CONFLICT (lead_key) DO UPDATE SET
          name = EXCLUDED.name,
          lead_score = EXCLUDED.lead_score,
          lead_grade = EXCLUDED.lead_grade,
          phone = EXCLUDED.phone,
          email = EXCLUDED.email,
          website = EXCLUDED.website,
          details = EXCLUDED.details;
      `;

      try {
        await this.query(sql);
        count++;
      } catch (e) {
        console.warn("NeonDB insert failed:", key, e.message);
      }
    }
    return count;
  }
}

async function runNeonAutoPurge(overrideDays) {
  const d = await chrome.storage.local.get("gm_settings");
  const s = d.gm_settings || {};
  const connStr = s.neonConnectionString || "";
  const days = overrideDays != null ? overrideDays : Number(s.neonRetentionDays || 30);

  const now = Date.now();
  const maxAgeMs = days * 24 * 60 * 60 * 1000;
  const localData = await chrome.storage.local.get(K_LEADS);
  const allLeads = localData[K_LEADS] || [];

  if (days > 0) {
    const freshLeads = allLeads.filter((l) => {
      if (!l.scrapedAt) return true;
      const t = new Date(l.scrapedAt).getTime();
      return !isNaN(t) ? (now - t) <= maxAgeMs : true;
    });

    if (freshLeads.length !== allLeads.length) {
      await saveLeadsWithSegmentation(freshLeads);
    }
  }

  if (connStr && days > 0) {
    try {
      const client = new NeonDBClient(connStr);
      await client.purgeOlderThanDays(days);
    } catch (e) {
      console.warn("[NeonDB Auto-Purge] Warning:", e.message);
    }
  }
}

try {
  chrome.alarms.create("neonAutoPurge", { periodInMinutes: 60 });
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm && alarm.name === "neonAutoPurge") runNeonAutoPurge();
  });
} catch (e) {}

async function mergeLeadInStorage(updated) {
  const leads = await getLeads();
  const i = leads.findIndex(
    (l) => (l.placeId && l.placeId === updated.placeId) || (l.mapsUrl && l.mapsUrl === updated.mapsUrl)
  );
  if (i >= 0) {
    leads[i] = updated;
    await saveLeadsWithSegmentation(leads);
  }
}

function mergeEnrichment(lead, e) {
  if (!lead.email && e.emails[0]) lead.email = e.emails[0];
  if (e.emails[1]) lead.email2 = e.emails[1];
  if (e.emails[2]) lead.email3 = e.emails[2];
  if (!lead.phone && e.phones[0]) lead.phone = e.phones[0];
  if (e.phones[1]) lead.phone2 = e.phones[1];
  if (e.phones[2]) lead.phone3 = e.phones[2];
  for (const k of ["facebook", "instagram", "linkedin", "twitter", "youtube", "tiktok"]) {
    if (!lead[k] && e.social[k]) lead[k] = e.social[k];
  }
  if (e.title) lead.websiteTitle = e.title;
  if (e.description) lead.websiteDescription = e.description;
  if (e.cms) lead.cms = e.cms;
  if (e.analytics && e.analytics.length) lead.analytics = e.analytics.join(", ");
  if (e.pixels && e.pixels.length) lead.pixels = e.pixels.join(", ");
  if (e.businessAge && e.businessAge > (lead.businessAge || 0)) {
    lead.businessAge = e.businessAge;
    lead.estYear = e.estYear;
  }
  if (e.contactPageUrl) lead.contactPageUrl = e.contactPageUrl;

  if (typeof scoreLead === "function") {
    scoreLead(lead);
  }
}

// ---------- webhook ----------
async function sendWebhook(url) {
  const leads = await getLeads();
  const body = JSON.stringify({
    leads,
    count: leads.length,
    exportedAt: new Date().toISOString(),
  });
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  return { ok: res.ok, status: res.status };
}

// ---------- alarms ----------
function setupAlarm(freq) {
  if (!freq || freq === "off") {
    chrome.alarms.clear("gm_rescrape");
    return;
  }
  const mins = freq === "weekly" ? 60 * 24 * 7 : freq === "monthly" ? 60 * 24 * 30 : 60 * 24;
  chrome.alarms.create("gm_rescrape", { delayInMinutes: mins, periodInMinutes: mins });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "gm_rescrape") {
    chrome.notifications.create("gm_rescrape_reminder", {
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: "Google Maps Lead Extractor",
      message: "Time to refresh your leads. Re-run your saved searches.",
    });
  }
});

// ---------- tab helpers ----------
async function ensureContentScript(tabId, scriptFile = "content.js") {
  try {
    const res = await sendMsg(tabId, { action: "ping" }, 1);
    if (res && res.pong) return true;
  } catch (e) {}

  return chrome.scripting.executeScript({ target: { tabId }, files: ["lib/browserPolyfill.js", "lib/leadScorer.js", scriptFile] }).catch(() => {});
}

function waitForTabComplete(tabId, timeout = 30000) {
  return new Promise((resolve) => {
    const started = Date.now();
    function check() {
      chrome.tabs.get(tabId, (t) => {
        if (chrome.runtime.lastError || !t) return resolve(false);
        if (t.status === "complete") return resolve(true);
        if (Date.now() - started > timeout) return resolve(false);
        setTimeout(check, 250);
      });
    }
    check();
  });
}

async function sendMsg(tabId, msg, attempts = 20) {
  for (let i = 0; i < attempts; i++) {
    try {
      return await chrome.tabs.sendMessage(tabId, msg);
    } catch (e) {
      await sleep(400);
    }
  }
  return null;
}

async function runSearch(query, config) {
  try {
    const q = query || "";
    const url = "https://www.google.com/maps/search/" + encodeURIComponent(q);

    const cfg = Object.assign({}, DEFAULT_CONFIG, config || {});
    const runPayload = {
      active: true,
      mode: "search",
      query: q,
      config: cfg,
      processed: [],
      grid: null,
      currentCenter: null,
      directUrls: [],
      collectedCount: 0,
      pageStartCount: 0,
      currentUrl: url,
    };
    const statusPayload = {
      running: true,
      mode: "search",
      query: q,
      collected: 0,
      config: cfg,
    };
    await chrome.storage.local.set({ [K_RUN]: runPayload, [K_STATUS]: statusPayload });

    const tab = await chrome.tabs.create({ url, active: true });
    if (tab && tab.id) {
      await waitForTabComplete(tab.id, 15000).catch(() => {});
      await sleep(800);
      await ensureContentScript(tab.id).catch(() => {});
      sendMsg(tab.id, {
        action: "start",
        config: Object.assign({}, cfg, { query: q, mode: "search" }),
      }).catch(() => {});
    }
    return { ok: true, tabId: tab ? tab.id : null };
  } catch (e) {
    bgLog("error", "runSearch error: " + (e && e.message ? e.message : e));
    return { ok: false, error: String(e) };
  }
}

async function runImport(config) {
  const urls = (config && config.urls) || [];
  if (!urls.length) return { ok: false };
  const tab = await chrome.tabs.create({ url: urls[0], active: true });
  await waitForTabComplete(tab.id);
  await sleep(1200);
  await ensureContentScript(tab.id);
  const reply = await sendMsg(tab.id, {
    action: "start",
    config: Object.assign({}, config, { mode: "direct", urls }),
  });
  if (!reply) bgLog("error", "import start message failed for tab " + tab.id);
  return { ok: !!reply, reply };
}

function purgeOldLogs(logArr) {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  return (logArr || []).filter((item) => {
    if (!item || !item.t) return false;
    const t = new Date(item.t).getTime();
    return !isNaN(t) && t >= cutoff;
  });
}

function bgLog(type, text) {
  try {
    chrome.storage.local.get("gm_log", (d) => {
      let arr = purgeOldLogs(d && d.gm_log);
      arr.push({ t: new Date().toISOString(), type, text: String(text).slice(0, 400) });
      if (arr.length > 500) arr = arr.slice(-500);
      chrome.storage.local.set({ gm_log: arr });
    });
  } catch (e) {}
}

// ---------- queue ----------
const queue = { queries: [], index: 0, active: false, config: null };

function saveQueue() {
  chrome.storage.local.set({ [K_QUEUE]: { queries: queue.queries, index: queue.index, active: queue.active } });
}

async function startQueue(queries, config) {
  if (queue.active) return { ok: false, reason: "queue-running" };
  queue.queries = (queries || []).filter(Boolean);
  queue.index = 0;
  queue.active = queue.queries.length > 0;
  queue.config = config || {};
  saveQueue();
  if (queue.active) await runNextQuery();
  return { ok: true, total: queue.queries.length };
}

async function runNextQuery() {
  if (!queue.active) return;
  if (queue.index >= queue.queries.length) {
    queue.active = false;
    queue.queries = [];
    saveQueue();
    if (queue.config.enrichAfter) runEnrichmentPass(queue.config.workers || 3);
    return;
  }
  const q = queue.queries[queue.index];
  await runSearch(q, queue.config);
  saveQueue();
}

function cancelQueue() {
  queue.active = false;
  queue.queries = [];
  saveQueue();
}

// ---------- message router ----------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  switch (msg && msg.action) {
    case "keepAlive":
      try {
        chrome.runtime.getPlatformInfo(() => {});
      } catch (e) {}
      sendResponse({ ok: true });
      return false;
    case "enrich":
      enrichWebsite(msg.url)
        .then((e) => sendResponse({ ok: true, enrichment: e }))
        .catch(() => sendResponse({ ok: false }));
      return true;

    case "startEnrich":
      runEnrichmentPass(msg.workers).then(() => sendResponse({ ok: true }));
      return true;

    case "enrichStatus":
      chrome.storage.local.get(K_STATUS, (d) => {
        sendResponse({ enrich: (d[K_STATUS] || {}).enrich || null });
      });
      return true;

    case "runSearch":
      runSearch(msg.query, msg.config)
        .then((r) => sendResponse(r))
        .catch((e) => sendResponse({ ok: false, error: String(e) }));
      return true;

    case "runImport":
      runImport(msg.config)
        .then((r) => sendResponse(r))
        .catch((e) => sendResponse({ ok: false, error: String(e) }));
      return true;

    case "runQueue":
      startQueue(msg.queries, msg.config)
        .then((r) => sendResponse(r))
        .catch((e) => sendResponse({ ok: false, error: String(e) }));
      return true;

    case "cancelQueue":
      cancelQueue();
      sendResponse({ ok: true });
      return false;

    case "webhook":
      sendWebhook(msg.url)
        .then((r) => sendResponse(r))
        .catch((e) => sendResponse({ ok: false, error: String(e) }));
      return true;

    case "testNeonConnection": {
      (async () => {
        try {
          const client = new NeonDBClient(msg.connStr);
          await client.initSchema();
          sendResponse({ ok: true, message: "NeonDB Table Schema Initialized & Active!" });
        } catch (e) {
          sendResponse({ ok: false, error: e.message });
        }
      })();
      return true;
    }

    case "syncNeonNow": {
      (async () => {
        try {
          const client = new NeonDBClient(msg.connStr);
          await client.initSchema();
          const d = await chrome.storage.local.get(K_LEADS);
          const leads = d[K_LEADS] || [];
          const count = await client.saveLeadsBatch(leads);
          sendResponse({ ok: true, syncedCount: count });
        } catch (e) {
          sendResponse({ ok: false, error: e.message });
        }
      })();
      return true;
    }

    case "purgeNeonNow": {
      (async () => {
        try {
          const days = Number(msg.days || 3);
          await runNeonAutoPurge(days);
          sendResponse({ ok: true, message: `Successfully purged leads older than ${days} days!` });
        } catch (e) {
          sendResponse({ ok: false, error: e.message });
        }
      })();
      return true;
    }

    case "setupAlarm":
      setupAlarm(msg.frequency);
      sendResponse({ ok: true });
      return false;

    case "openMapsSearch": {
      const q = encodeURIComponent(msg.query || "");
      chrome.tabs.create({ url: "https://www.google.com/maps/search/" + q, active: true });
      sendResponse({ ok: true });
      return false;
    }

    case "scrapeDone": {
      if (queue.active) {
        queue.index++;
        saveQueue();
        runNextQuery();
      } else {
        chrome.storage.local.get(K_STATUS, (d) => {
          const cfg = (d[K_STATUS] || {}).config || {};
          if (cfg.enrichAfter) runEnrichmentPass(cfg.workers || 3);
        });
      }
      sendResponse({ ok: true });
      return false;
    }

    default:
      sendResponse({ ok: false, error: "unknown action" });
      return false;
  }
});