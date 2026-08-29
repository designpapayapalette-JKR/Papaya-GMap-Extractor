(() => {
  "use strict";

  if (window.__universalExtractorLoaded) return;
  if (window.location.host.includes("google.") && (window.location.pathname.includes("/maps") || window.location.pathname.includes("/search"))) return;
  window.__universalExtractorLoaded = true;

  const K_LEADS = "gm_leads";
  const K_SEEN = "gm_seen";

  const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const PHONE_REGEX = /(?<!\d)\+?\(?\d[\d\s().\-/]{6,21}/g;

  const SOCIAL_REGEX = {
    facebook: /https?:\/\/(www\.)?(facebook\.com|fb\.com)\/[a-zA-Z0-9._-]+/gi,
    instagram: /https?:\/\/(www\.)?instagram\.com\/[a-zA-Z0-9._-]+/gi,
    linkedin: /https?:\/\/(www\.)?linkedin\.com\/(in|company)\/[a-zA-Z0-9._-]+/gi,
    twitter: /https?:\/\/(www\.)?(twitter\.com|x\.com)\/[a-zA-Z0-9._-]+/gi,
    youtube: /https?:\/\/(www\.)?youtube\.com\/(user|channel|c|@[a-zA-Z0-9._-]+)/gi,
    tiktok: /https?:\/\/(www\.)?tiktok\.com\/@[a-zA-Z0-9._-]+/gi,
  };

  /**
   * Helper to clean strings
   */
  function cleanStr(s) {
    return String(s || "").replace(/\s+/g, " ").trim();
  }

  /**
   * Universal Email Harvester with Domain Filtering
   */
  function getCleanEmails(html) {
    const raw = Array.from(html.matchAll(EMAIL_REGEX)).map((m) => m[0].toLowerCase());
    const mailto = Array.from(document.querySelectorAll('a[href^="mailto:"]')).map((a) =>
      a.href.replace(/^mailto:/i, "").split("?")[0].toLowerCase().trim()
    );
    const set = new Set([...raw, ...mailto]);
    return Array.from(set).filter(
      (e) =>
        !/\.(png|jpg|jpeg|gif|svg|webp|css|js)$/i.test(e) &&
        !e.includes("example.com") &&
        !e.includes("domain.com") &&
        !e.includes("sentry.io") &&
        !e.includes("wixpress.com") &&
        e.length < 80
    );
  }

  /**
   * Validates a raw phone candidate (7-15 digits, not a date / IP / short
   * contiguous digit run).
   */
  function isPhoneCandidate(p) {
    const s = String(p || "").trim();
    const digits = s.replace(/[^\d]/g, "");
    if (digits.length < 7 || digits.length > 15) return false;
    if (/^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(s)) return false;
    if (/^\d{1,3}(\.\d{1,3}){2,3}$/.test(s)) return false;
    const core = s.replace(/^\+?\(?/, "").replace(/[\s().\-/]+$/g, "");
    if (!/^\+/.test(s) && !/[^\d]/.test(core) && digits.length < 10) return false;
    return true;
  }

  /**
   * Universal Phone Harvester
   */
  function getCleanPhones(text) {
    const raw = Array.from(text.matchAll(PHONE_REGEX)).map((m) => m[0].trim());
    const tel = Array.from(document.querySelectorAll('a[href^="tel:"]')).map((a) => {
      const v = a.href.replace(/^tel:/i, "").trim();
      const digits = v.replace(/\D/g, "");
      return /^\+/.test(v) && digits.length >= 7 && digits.length <= 15 ? "+" + digits : v;
    });
    const set = new Set([...tel, ...raw]);
    return Array.from(set).filter(isPhoneCandidate);
  }

  /**
   * Universal Social Links Harvester
   */
  function getSocialLinks(html) {
    const res = {};
    for (const k in SOCIAL_REGEX) {
      const m = Array.from(html.matchAll(SOCIAL_REGEX[k])).map((x) => x[0]);
      if (m.length > 0) res[k] = m[0];
    }
    return res;
  }

  /**
   * Layer 1: Schema.org & Embedded JSON State Extractor
   */
  function extractSchemaEntities() {
    const entities = [];
    const scripts = Array.from(
      document.querySelectorAll('script[type="application/ld+json"], script[id*="json" i], script[id*="state" i], script[id*="NEXT" i]')
    );

    for (const script of scripts) {
      try {
        const txt = script.textContent;
        if (!txt || txt.length < 10) continue;
        const json = JSON.parse(txt);
        const items = Array.isArray(json) ? json : json["@graph"] ? json["@graph"] : [json];

        for (const item of items) {
          if (!item || typeof item !== "object") continue;

          // Check if item looks like a Business, Person, or Organization
          const name = item.name || item.legalName || item.title;
          const type = item["@type"] || item.type || "Organization";

          if (name && typeof name === "string" && name.length >= 2 && name.length <= 100) {
            const url = item.url || item.website || item.sameAs || item.domain || "";
            const phone = item.telephone || item.phone || "";
            const email = item.email || "";
            const addrObj = item.address;
            let address = "";
            if (typeof addrObj === "string") address = addrObj;
            else if (addrObj && typeof addrObj === "object") {
              address = [addrObj.streetAddress, addrObj.addressLocality, addrObj.addressRegion, addrObj.postalCode, addrObj.addressCountry]
                .filter(Boolean)
                .join(", ");
            }

            entities.push({
              name: cleanStr(name),
              category: String(type),
              phone: cleanStr(phone),
              email: cleanStr(email),
              website: typeof url === "string" ? url : window.location.href,
              address: cleanStr(address),
              rating: item.aggregateRating ? item.aggregateRating.ratingValue : "",
              reviews: item.aggregateRating ? item.aggregateRating.reviewCount : "",
            });
          }
        }
      } catch (e) {}
    }
    return entities;
  }

  /**
   * Layer 2: Repeating Containers (Cards, Table Rows, List Items, Grids)
   */
  function extractContainerCards() {
    const cards = [];
    const seenNames = new Set();

    // Selectors covering Crunchbase, Yelp, YellowPages, Clutch, ProductHunt, G2, Capterra, HTML Tables, Lists
    const selectors = [
      'grid-row', 'mat-row', 'tr', 'li',
      'a[href*="/organization/"]', 'a[href*="/company/"]', 'a[href*="/biz/"]', 'a[href*="/listing/"]',
      'div[class*="card" i]', 'div[class*="item" i]', 'div[class*="result" i]', 'div[class*="listing" i]',
      'div[class*="row" i]', 'div[class*="grid" i]', 'div[class*="member" i]', 'div[class*="profile" i]',
      'div[class*="company" i]', 'div[class*="vendor" i]', 'article', 'section'
    ];

    const elements = Array.from(document.querySelectorAll(selectors.join(", ")));

    for (const el of elements) {
      // Find name header/link
      const heading = el.tagName.toLowerCase() === "a" ? el : el.querySelector("h1, h2, h3, h4, h5, a[class*='title' i], a[class*='name' i], .title, .name, [class*='title' i], [class*='name' i], b, strong");
      if (!heading) continue;

      const name = cleanStr(heading.textContent);
      if (!name || name.length < 2 || name.length > 90 || seenNames.has(name.toLowerCase())) continue;

      // Filter out navigation/junk titles
      if (/^(home|about|contact|login|sign up|privacy|terms|menu|search|filter|next|previous|read more|view all)$/i.test(name)) continue;

      const html = el.innerHTML || "";
      const text = el.textContent || "";

      const emails = getCleanEmails(html);
      const phones = getCleanPhones(text);
      const link = el.querySelector('a[href^="http"]:not([href*="' + window.location.hostname + '"])') || el.querySelector('a[href^="http"]');
      const website = link ? link.href : window.location.href;

      seenNames.add(name.toLowerCase());
      cards.push({
        name,
        category: window.location.hostname.includes("crunchbase") ? "Crunchbase Organization" : "Extracted Directory Lead",
        phone: phones[0] || "",
        email: emails[0] || "",
        website,
        address: "",
        mapsUrl: link ? link.href : window.location.href,
      });
    }

    return cards;
  }

  /**
   * Layer 3: Email & Phone DOM Block Harvester (For pages with scattered contact info)
   */
  function extractBlockLeads() {
    const leads = [];
    const seenEmails = new Set();
    const emails = getCleanEmails(document.documentElement.innerHTML);

    for (const email of emails) {
      if (seenEmails.has(email)) continue;
      seenEmails.add(email);

      // Find the anchor or text element containing this email
      const anchor = Array.from(document.querySelectorAll('a[href*="' + email + '"]')).pop();
      const parent = anchor ? anchor.closest('div, li, tr, p, section, article') : document.body;

      let name = "";
      if (parent) {
        const head = parent.querySelector("h1, h2, h3, h4, h5, b, strong, .name, [class*='name' i]");
        if (head) name = cleanStr(head.textContent);
      }

      if (!name || name.length < 2 || name.length > 80) {
        // Fallback: derive name from email prefix (e.g. john.smith -> John Smith)
        const prefix = email.split("@")[0].replace(/[._-]/g, " ");
        name = prefix.replace(/\b\w/g, (l) => l.toUpperCase()) + " (" + email.split("@")[1] + ")";
      }

      const text = parent ? parent.textContent : document.body.innerText;
      const phones = getCleanPhones(text);
      const link = parent ? parent.querySelector('a[href^="http"]:not([href*="' + window.location.hostname + '"])') : null;

      leads.push({
        name,
        category: "Contact Lead",
        phone: phones[0] || "",
        email,
        website: link ? link.href : window.location.href,
        address: "",
        mapsUrl: window.location.href,
      });
    }

    return leads;
  }

  /**
   * Universal DOM Analyzer (Hyper-Fast 5ms Inspection for Popup Page Intelligence)
   */
  function analyzeCurrentPage() {
    const bodyTxt = (document.body ? document.body.innerText : "").slice(0, 40000);
    const bodyHtml = (document.body ? document.body.innerHTML : "").slice(0, 80000);

    // Fast Email Extraction
    const mailto = Array.from(document.querySelectorAll('a[href^="mailto:"]')).map((a) =>
      a.href.replace(/^mailto:/i, "").split("?")[0].toLowerCase().trim()
    );
    const rawEmails = Array.from(bodyHtml.matchAll(EMAIL_REGEX)).map((m) => m[0].toLowerCase());
    const emails = Array.from(new Set([...mailto, ...rawEmails])).filter(
      (e) => !/\.(png|jpg|jpeg|gif|svg|webp)$/i.test(e) && e.length < 80
    );

    // Fast Phone Extraction
    const tel = Array.from(document.querySelectorAll('a[href^="tel:"]')).map((a) => {
      const v = a.href.replace(/^tel:/i, "").trim();
      const digits = v.replace(/\D/g, "");
      return /^\+/.test(v) && digits.length >= 7 && digits.length <= 15 ? "+" + digits : v;
    });
    const rawPhones = Array.from(bodyTxt.matchAll(PHONE_REGEX)).map((m) => m[0].trim());
    const phones = Array.from(new Set([...tel, ...rawPhones])).filter(isPhoneCandidate);

    // Fast Social Links Extraction
    const socialLinks = getSocialLinks(bodyHtml);

    // Fast Card & Container Count
    const cardsCount = document.querySelectorAll(
      'grid-row, mat-row, tr, li, a[href*="/organization/"], a[href*="/company/"], div[class*="card" i], div[class*="result" i], div[class*="item" i]'
    ).length;

    const contactAnchor = Array.from(document.querySelectorAll('a[href]')).find((a) =>
      /contact|about|reach-us|get-in-touch/i.test(a.textContent || a.href)
    );

    return {
      pageTitle: document.title || "Web Page",
      pageUrl: window.location.href,
      domain: window.location.hostname,
      emails,
      phones,
      socialLinks,
      schemaEntities: [],
      directoryItemsCount: Math.min(cardsCount, 100),
      contactPageUrl: contactAnchor ? contactAnchor.href : "",
    };
  }

  /**
   * Universal Lead Extractor Engine
   */
  async function extractLeadsFromPage() {
    const analysis = analyzeCurrentPage();
    const leads = [];
    const seenKeys = new Set();

    function addLead(data) {
      if (!data || !data.name) return;
      const key = (data.name + "_" + (data.email || data.website)).toLowerCase();
      if (seenKeys.has(key)) return;
      seenKeys.add(key);

      const leadObj = createLeadObject(data);
      leads.push(leadObj);
    }

    // 1. Try Layer 2 Container Cards (Crunchbase rows, Yelp cards, ProductHunt items, Tables)
    const cards = extractContainerCards();
    for (const c of cards) {
      addLead(c);
    }

    // 2. Try Layer 1 Schema Entities
    const schemaEntities = extractSchemaEntities();
    for (const s of schemaEntities) {
      addLead(s);
    }

    // 3. Try Layer 3 Email/Phone Block Harvester
    const blockLeads = extractBlockLeads();
    for (const b of blockLeads) {
      addLead(b);
    }

    // 4. Layer 4 Primary Page Fallback Lead (If no distinct items found)
    if (leads.length === 0) {
      const siteName = document.title ? document.title.split(/[-|–]/)[0].trim() : window.location.hostname;
      addLead({
        name: siteName || window.location.hostname,
        category: "Web Lead",
        phone: analysis.phones[0] || "",
        email: analysis.emails[0] || "",
        website: window.location.href,
        address: "",
        social: analysis.socialLinks,
      });
    }

    // Save leads to Chrome Storage
    let savedCount = 0;
    try {
      const d = await chrome.storage.local.get([K_LEADS, K_SEEN]);
      const existingLeads = d[K_LEADS] || [];
      const seenArr = d[K_SEEN] || [];

      for (const lead of leads) {
        const key = lead.placeId || lead.website || lead.name;
        if (seenArr.includes(key)) continue;
        seenArr.push(key);
        existingLeads.push(lead);
        savedCount++;
      }

      await saveLeadsWithSegmentation(existingLeads, seenArr);
    } catch (e) {
      console.warn("Storage write fallback inside content script:", e.message);
    }

    return { ok: true, totalExtracted: leads.length, newSaved: savedCount, leads: leads };
  }

  function createLeadObject(data) {
    const social = data.social || {};
    const lead = {
      name: data.name || "Web Lead",
      category: data.category || "General Business",
      rating: data.rating || "",
      reviews: data.reviews || "",
      address: data.address || "",
      phone: data.phone || "",
      phone2: "",
      phone3: "",
      website: data.website || window.location.href,
      email: data.email || "",
      email2: "",
      email3: "",
      facebook: social.facebook || "",
      instagram: social.instagram || "",
      linkedin: social.linkedin || "",
      twitter: social.twitter || "",
      youtube: social.youtube || "",
      tiktok: social.tiktok || "",
      hours: "",
      priceLevel: "",
      plusCode: "",
      lat: "",
      lng: "",
      placeId: data.website || (window.location.hostname + "_" + data.name),
      cid: "",
      mapsUrl: data.mapsUrl || data.website || window.location.href,
      status: "Active",
      claimed: "Verified",
      description: document.title || "",
      photosCount: "1",
      attributes: "Source: " + window.location.hostname,
      bookingLink: "",
      menuLink: "",
      reservationLink: "",
      orderLinks: "",
      reviewTags: "",
      topReviews: [],
      websiteTitle: document.title || "",
      websiteDescription: "",
      cms: "",
      analytics: "",
      pixels: "",
      contactPageUrl: "",
      businessAge: 0,
      estYear: 0,
      leadScore: 80,
      leadGrade: "B",
      query: "Web Extractor: " + window.location.hostname,
      scrapedAt: new Date().toISOString(),
      tags: ["Web Page"],
      followUp: "",
      leadSource: "Universal Web",
      sourceUrl: window.location.href,
      sourceDomain: window.location.hostname || "web",
      sourcePageTitle: document.title || "",
    };

    try {
      if (typeof scoreLead === "function") {
        scoreLead(lead);
      }
    } catch (e) {
      lead.leadScore = 75;
      lead.leadGrade = "B";
    }
    return lead;
  }

  // ---------- Message RPC Router ----------
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    switch (msg && msg.action) {
      case "ping":
        sendResponse({ pong: true, ok: true, mode: "universal" });
        return false;

      case "analyzePage":
        try {
          sendResponse({ ok: true, analysis: analyzeCurrentPage() });
        } catch (e) {
          sendResponse({ ok: false, error: e.message });
        }
        return false;

      case "extractUniversalLeads":
        extractLeadsFromPage()
          .then((res) => sendResponse(res))
          .catch((e) => sendResponse({ ok: false, error: e.message }));
        return true;

      default:
        return false;
    }
  });

})();
