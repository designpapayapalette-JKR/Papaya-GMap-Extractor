"use strict";

const COLUMNS = [
  ["Name", "name"], ["Lead Score", "leadScore"], ["Lead Grade", "leadGrade"],
  ["Maps Score", "mapsScore"], ["Maps Grade", "mapsGrade"], ["Opportunity Flags", "opportunityFlags"],
  ["Business Age", "businessAge"], ["Est. Year", "estYear"],
  ["Category", "category"], ["Rating", "rating"], ["Reviews", "reviews"],
  ["Address", "address"], ["Street", "street"], ["City", "city"], ["State", "state"],
  ["Postal Code", "postalCode"], ["Country", "country"],
  ["Phone", "phone"], ["Phone 2", "phone2"], ["Phone 3", "phone3"],
  ["Website", "website"], ["Email", "email"], ["Email 2", "email2"], ["Email 3", "email3"],
  ["Hours", "hours"], ["Price Level", "priceLevel"], ["Plus Code", "plusCode"],
  ["Latitude", "lat"], ["Longitude", "lng"], ["Place ID", "placeId"], ["CID", "cid"],
  ["Maps URL", "mapsUrl"], ["Status", "status"], ["Claimed", "claimed"],
  ["Description", "description"], ["Photos Count", "photosCount"], ["Attributes", "attributes"],
  ["Booking Link", "bookingLink"], ["Menu Link", "menuLink"], ["Order Link", "orderLinks"],
  ["Reservation Link", "reservationLink"], ["Review Tags", "reviewTags"],
  ["Facebook", "facebook"], ["Instagram", "instagram"], ["LinkedIn", "linkedin"],
  ["Twitter", "twitter"], ["YouTube", "youtube"], ["TikTok", "tiktok"],
  ["Website Title", "websiteTitle"], ["Website Description", "websiteDescription"],
  ["CMS", "cms"], ["Analytics", "analytics"], ["Pixels", "pixels"], ["Contact Page", "contactPageUrl"],
  ["Tags", "tags"], ["Follow-Up", "followUp"], ["Query", "query"], ["Scraped At", "scrapedAt"],
];

const DEFAULT_COLS = [
  "name", "leadScore", "leadGrade", "mapsScore", "opportunityFlags", "businessAge",
  "category", "rating", "reviews", "address", "city", "state", "country", "phone", "website", "email",
  "hours", "placeId", "mapsUrl", "status", "facebook", "instagram", "linkedin", "cms", "pixels",
];

const $ = (id) => document.getElementById(id);
const els = {
  conn: $("conn"), query: $("query"), maxResults: $("maxResults"), scrollPause: $("scrollPause"),
  gridSweep: $("gridSweep"), gridMaxDepth: $("gridMaxDepth"), gridMaxSearches: $("gridMaxSearches"),
  startPage: $("startPage"), pageSize: $("pageSize"),
  deepDetails: $("deepDetails"), collectReviews: $("collectReviews"), maxReviews: $("maxReviews"),
  llmProvider: $("llmProvider"), llmApiKey: $("llmApiKey"), llmModel: $("llmModel"), llmBaseUrl: $("llmBaseUrl"), btnTestLLM: $("btnTestLLM"),
  enrichAfter: $("enrichAfter"), workers: $("workers"), btnEnrich: $("btnEnrich"),
  sortOrder: $("sortOrder"), filterAgePreset: $("filterAgePreset"),
  minRating: $("minRating"), minReviews: $("minReviews"), filterOpportunity: $("filterOpportunity"),
  requireWebsite: $("requireWebsite"), requirePhone: $("requirePhone"), requireClaimed: $("requireClaimed"),
  onlyOperational: $("onlyOperational"),
  exportFormat: $("exportFormat"), dedupe: $("dedupe"), colsBox: $("colsBox"), btnExport: $("btnExport"),
  btnMap: $("btnMap"), btnViewer: $("btnViewer"), webhookUrl: $("webhookUrl"), btnWebhook: $("btnWebhook"),
  batchQueries: $("batchQueries"), btnQueue: $("btnQueue"), btnCancelQueue: $("btnCancelQueue"),
  directUrls: $("directUrls"), btnImport: $("btnImport"), btnClear: $("btnClear"),
  neonConnectionString: $("neonConnectionString"), neonRetentionDays: $("neonRetentionDays"),
  neonAutoSync: $("neonAutoSync"), neonAutoPurge: $("neonAutoPurge"),
  btnTestNeon: $("btnTestNeon"), btnSyncNeon: $("btnSyncNeon"), btnPurgeNeon: $("btnPurgeNeon"),
  btnStart: $("btnStart"), btnStop: $("btnStop"), btnDownload: $("btnDownload"),
  countLeads: $("countLeads"), statAvgScore: $("statAvgScore"), statHotLeads: $("statHotLeads"),
  progressBar: $("progressBar"), statusLine: $("statusLine"), exportCount: $("exportCount"),
  debugLog: $("debugLog"), logFilter: $("logFilter"), btnCopyLogs: $("btnCopyLogs"), btnClearLogs: $("btnClearLogs"),
  logBadge: $("logBadge"), logLastUpdated: $("logLastUpdated"),
  previewTableBody: $("previewTableBody"), btnOpenFullViewer: $("btnOpenFullViewer"), btnFooterViewer: $("btnFooterViewer"),
};

let pollTimer = null;

function setStatus(text, cls) {
  if (!els.statusLine) return;
  els.statusLine.textContent = text;
  els.statusLine.style.color = cls === "ok" ? "#34d399" : cls === "err" ? "#fb7185" : "#94a3b8";
}

function setConn(text, cls) {
  const badge = els.conn;
  if (!badge) return;
  badge.className = "conn-badge" + (cls ? " " + cls : "");

  const iconHtml = cls === "loading"
    ? '<svg class="conn-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><circle cx="12" cy="12" r="10" stroke-dasharray="32" stroke-dashoffset="10"/></svg>'
    : '<span class="conn-dot"></span>';

  badge.innerHTML = iconHtml + '<span>' + text + '</span>';
}

function normQuery(q) {
  return String(q || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function isMapsTab(tab) {
  return tab && /^https:\/\/(www\.)?google\.[a-z.]+\/(maps|search)/i.test(tab.url || "");
}

function queryFromUrl(url) {
  try {
    const u = new URL(url);
    const m = u.pathname.match(/\/maps\/search\/([^/]+)/);
    if (m) return decodeURIComponent(m[1].replace(/\+/g, " "));
    const q = u.searchParams.get("q");
    if (q) return q;
  } catch (e) {}
  return null;
}

function getActiveTab() {
  return chrome.tabs.query({ active: true, currentWindow: true }).then((t) => t[0] || null);
}

function sendToTab(tabId, msg, attempts = 8) {
  return (async () => {
    for (let i = 0; i < attempts; i++) {
      try {
        return await chrome.tabs.sendMessage(tabId, msg);
      } catch (e) {
        await new Promise((r) => setTimeout(r, 400));
      }
    }
    return null;
  })();
}

async function ensureContentScript(tabId, scriptFile = "content.js") {
  try {
    const res = await sendToTab(tabId, { action: "ping" }, 1);
    if (res && res.pong) return true;
  } catch (e) {}

  return chrome.scripting.executeScript({ target: { tabId }, files: ["lib/browserPolyfill.js", "lib/leadScorer.js", scriptFile] }).catch(() => {});
}

// ---------- settings ----------
function settingsPayload() {
  return {
    query: (els.query && els.query.value) || "",
    maxResults: Number((els.maxResults && els.maxResults.value) || 50),
    scrollPause: Number((els.scrollPause && els.scrollPause.value) || 900),
    gridSweep: (els.gridSweep && els.gridSweep.checked) || false,
    gridMaxDepth: Number((els.gridMaxDepth && els.gridMaxDepth.value) || 1),
    gridMaxSearches: Number((els.gridMaxSearches && els.gridMaxSearches.value) || 30),
    startPage: Number((els.startPage && els.startPage.value) || 1),
    pageSize: Number((els.pageSize && els.pageSize.value) || 20),
    collectReviews: (els.collectReviews && els.collectReviews.checked) || false,
    maxReviews: Number((els.maxReviews && els.maxReviews.value) || 20),
    deepDetails: (els.deepDetails && els.deepDetails.checked) || false,
    enrichAfter: (els.enrichAfter && els.enrichAfter.checked) || false,
    workers: Number((els.workers && els.workers.value) || 3),
    minLeadScore: Number((els.minLeadScore && els.minLeadScore.value) || 0),
    minBusinessAge: Number((els.minBusinessAge && els.minBusinessAge.value) || 0),
    minRating: Number((els.minRating && els.minRating.value) || 0),
    minReviews: Number((els.minReviews && els.minReviews.value) || 0),
    requireWebsite: (els.requireWebsite && els.requireWebsite.checked) || false,
    requirePhone: (els.requirePhone && els.requirePhone.checked) || false,
    requireEmail: (els.requireEmail && els.requireEmail.checked) || false,
    requirePixel: (els.requirePixel && els.requirePixel.checked) || false,
    requireClaimed: els.requireClaimed ? els.requireClaimed.checked : false,
    onlyOperational: els.onlyOperational ? els.onlyOperational.checked : false,
    exportFormat: els.exportFormat ? els.exportFormat.value : "csv",
    dedupe: els.dedupe ? els.dedupe.checked : true,
    webhookUrl: els.webhookUrl ? els.webhookUrl.value : "",
    batchQueries: els.batchQueries ? els.batchQueries.value : "",
    directUrls: els.directUrls ? els.directUrls.value : "",
    alarmFrequency: els.alarmFrequency ? els.alarmFrequency.value : "manual",
    llmProvider: els.llmProvider ? els.llmProvider.value : "groq",
    llmApiKey: els.llmApiKey ? els.llmApiKey.value.trim() : "",
    llmModel: els.llmModel ? els.llmModel.value.trim() : "llama-3.3-70b-versatile",
    llmBaseUrl: els.llmBaseUrl ? els.llmBaseUrl.value.trim() : "https://api.groq.com/openai/v1/chat/completions",
    neonConnectionString: els.neonConnectionString ? els.neonConnectionString.value.trim() : "postgresql://neondb_owner:npg_iNGcpRa5k8gt@ep-noisy-tree-azddwe0t-pooler.c-3.ap-southeast-1.aws.neon.tech/neondb?sslmode=require",
    neonRetentionDays: els.neonRetentionDays ? els.neonRetentionDays.value : "3",
    neonAutoSync: els.neonAutoSync ? els.neonAutoSync.checked : true,
    neonAutoPurge: els.neonAutoPurge ? els.neonAutoPurge.checked : true,
  };
}

function saveSettings() {
  chrome.storage.local.set({ gm_settings: settingsPayload() });
}

function loadSettings(cb) {
  chrome.storage.local.get("gm_settings", (d) => {
    const s = d.gm_settings || {};
    if (s.query != null && els.query) els.query.value = s.query;
    if (s.maxResults && els.maxResults) els.maxResults.value = s.maxResults;
    if (s.scrollPause && els.scrollPause) els.scrollPause.value = s.scrollPause;
    if (s.gridSweep != null && els.gridSweep) els.gridSweep.checked = s.gridSweep;
    if (s.gridMaxDepth != null && els.gridMaxDepth) els.gridMaxDepth.value = s.gridMaxDepth;
    if (s.gridMaxSearches != null && els.gridMaxSearches) els.gridMaxSearches.value = s.gridMaxSearches;
    if (s.startPage != null && els.startPage) els.startPage.value = s.startPage;
    if (s.pageSize != null && els.pageSize) els.pageSize.value = s.pageSize;
    if (s.deepDetails != null && els.deepDetails) els.deepDetails.checked = s.deepDetails;
    if (s.collectReviews != null && els.collectReviews) els.collectReviews.checked = s.collectReviews;
    if (s.maxReviews && els.maxReviews) els.maxReviews.value = s.maxReviews;
    if (s.enrichAfter != null && els.enrichAfter) els.enrichAfter.checked = s.enrichAfter;
    if (s.workers && els.workers) els.workers.value = s.workers;
    if (s.minLeadScore != null && els.minLeadScore) els.minLeadScore.value = s.minLeadScore;
    if (s.minBusinessAge != null && els.minBusinessAge) els.minBusinessAge.value = s.minBusinessAge;
    if (s.minRating != null && els.minRating) els.minRating.value = s.minRating;
    if (s.minReviews != null && els.minReviews) els.minReviews.value = s.minReviews;
    if (s.requireWebsite != null && els.requireWebsite) els.requireWebsite.checked = s.requireWebsite;
    if (s.requirePhone != null && els.requirePhone) els.requirePhone.checked = s.requirePhone;
    if (s.requireEmail != null && els.requireEmail) els.requireEmail.checked = s.requireEmail;
    if (s.requirePixel != null && els.requirePixel) els.requirePixel.checked = s.requirePixel;
    if (s.requireClaimed != null && els.requireClaimed) els.requireClaimed.checked = s.requireClaimed;
    if (s.onlyOperational != null && els.onlyOperational) els.onlyOperational.checked = s.onlyOperational;
    if (s.exportFormat != null && els.exportFormat) els.exportFormat.value = s.exportFormat;
    if (s.dedupe != null && els.dedupe) els.dedupe.checked = s.dedupe;
    if (s.webhookUrl != null && els.webhookUrl) els.webhookUrl.value = s.webhookUrl;
    if (s.batchQueries != null && els.batchQueries) els.batchQueries.value = s.batchQueries;
    if (s.directUrls != null && els.directUrls) els.directUrls.value = s.directUrls;
    if (s.alarmFrequency && els.alarmFrequency) els.alarmFrequency.value = s.alarmFrequency;
    if (s.llmProvider != null && els.llmProvider) els.llmProvider.value = s.llmProvider;
    if (s.llmApiKey != null && els.llmApiKey) els.llmApiKey.value = s.llmApiKey;
    if (s.llmModel != null && els.llmModel) els.llmModel.value = s.llmModel;
    if (s.llmBaseUrl != null && els.llmBaseUrl) els.llmBaseUrl.value = s.llmBaseUrl;
    if (s.neonConnectionString != null && els.neonConnectionString) els.neonConnectionString.value = s.neonConnectionString;
    if (s.neonRetentionDays != null && els.neonRetentionDays) els.neonRetentionDays.value = s.neonRetentionDays;
    if (s.neonAutoSync != null && els.neonAutoSync) els.neonAutoSync.checked = s.neonAutoSync;
    if (s.neonAutoPurge != null && els.neonAutoPurge) els.neonAutoPurge.checked = s.neonAutoPurge;
    if (cb) cb();
  });
}

// ---------- columns ----------
function buildColsBox() {
  if (!els.colsBox) return;
  const saved = (JSON.parse(localStorage.getItem("gm_cols") || "null")) || DEFAULT_COLS;
  els.colsBox.innerHTML = "";
  for (const [label, key] of COLUMNS) {
    const lab = document.createElement("label");
    lab.className = "check";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = saved.includes(key);
    input.dataset.key = key;
    input.addEventListener("change", () => {
      localStorage.setItem("gm_cols", JSON.stringify(selectedColumns().map((c) => c[1])));
    });
    const span = document.createElement("span");
    span.textContent = label;
    lab.appendChild(input);
    lab.appendChild(span);
    els.colsBox.appendChild(lab);
  }
}

function selectedColumns() {
  if (!els.colsBox) return COLUMNS.filter((c) => DEFAULT_COLS.includes(c[1]));
  const keys = Array.from(els.colsBox.querySelectorAll("input:checked")).map((i) => i.dataset.key);
  return COLUMNS.filter((c) => keys.includes(c[1]));
}

// ---------- scrape control ----------
function currentConfig() {
  return {
    maxResults: Number(els.maxResults ? els.maxResults.value : 50) || 50,
    scrollPause: Number(els.scrollPause ? els.scrollPause.value : 900) || 900,
    gridSweep: els.gridSweep ? els.gridSweep.checked : true,
    gridMaxDepth: Number(els.gridMaxDepth ? els.gridMaxDepth.value : 1) || 1,
    gridMaxSearches: Number(els.gridMaxSearches ? els.gridMaxSearches.value : 30) || 30,
    startPage: Number(els.startPage ? els.startPage.value : 1) || 1,
    pageSize: Number(els.pageSize ? els.pageSize.value : 20) || 20,
    deepDetails: els.deepDetails ? els.deepDetails.checked : false,
    collectReviews: els.collectReviews ? els.collectReviews.checked : false,
    maxReviews: Number(els.maxReviews ? els.maxReviews.value : 20) || 20,
    collectAttributes: true,
    gridResetLimit: 12,
    maxStallRounds: 4,
    enrichAfter: els.enrichAfter ? els.enrichAfter.checked : true,
    workers: Number(els.workers ? els.workers.value : 3) || 3,
  };
}

async function startScraping() {
  saveSettings();
  const query = els.query ? els.query.value.trim() : "";
  const cfg = currentConfig();
  const tab = await getActiveTab();

  // Optimistically set active scrape state immediately
  const initialStatus = {
    running: true,
    mode: "search",
    query: query,
    collected: (els.countLeads ? parseInt(els.countLeads.textContent) : 0) || 0,
    config: cfg,
  };
  await chrome.storage.local.set({ gm_status: initialStatus });
  applyStatus(initialStatus);

  if (tab && isMapsTab(tab)) {
    const urlQuery = queryFromUrl(tab.url);
    const finalQuery = query || urlQuery || "";
    await ensureContentScript(tab.id, "content.js");
    const reply = await sendToTab(tab.id, { action: "start", config: Object.assign({}, cfg, { query: finalQuery, mode: "search" }) }, 10);
    if (reply && reply.reason === "already-running") {
      setStatus("A scrape is already running.", "ok");
    } else if (reply && reply.ok) {
      setStatus("Scraping started on Google Maps…", "ok");
    } else {
      if (!finalQuery) {
        setStatus("Enter a search query first.", "err");
        return;
      }
      const r = await runSearchViaBg(finalQuery, cfg);
      if (r) setStatus("Google Maps opened & scraping started…", "ok");
      else setStatus("Failed to start scrape.", "err");
    }
  } else {
    if (!query) {
      setStatus("Enter a search query (e.g. Plumbers in Austin, TX)", "err");
      return;
    }
    setStatus("Opening Google Maps search & starting extraction…", "ok");
    const r = await runSearchViaBg(query, cfg);
    if (r) setStatus("Google Maps opened & extraction active!", "ok");
    else setStatus("Failed to open search tab.", "err");
  }

  if (els.btnStart) els.btnStart.disabled = true;
  if (els.btnStop) els.btnStop.disabled = false;
  startPolling();
}

async function runSearchViaBg(query, cfg) {
  try {
    const r = await chrome.runtime.sendMessage({ action: "runSearch", query, config: cfg });
    return !!(r && r.ok);
  } catch (e) {
    return false;
  }
}

async function stopScraping() {
  chrome.storage.local.get("gm_run", (d) => {
    if (d.gm_run) {
      d.gm_run.active = false;
      chrome.storage.local.set({ gm_run: d.gm_run });
    }
  });
  const tab = await getActiveTab();
  if (tab && isMapsTab(tab)) {
    try { await sendToTab(tab.id, { action: "stop" }, 3); } catch (e) {}
  }
  setStatus("Stopping…");
  refresh();
}

// ---------- enrichment ----------
async function enrichNow() {
  saveSettings();
  setStatus("Enriching leads…", "ok");
  if (els.btnEnrich) els.btnEnrich.disabled = true;
  try {
    await chrome.runtime.sendMessage({ action: "startEnrich", workers: Number(els.workers ? els.workers.value : 3) || 3 });
  } catch (e) {}
  startPolling();
}

// ---------- batch / import ----------
async function startBatch() {
  saveSettings();
  const queries = (els.batchQueries ? els.batchQueries.value : "").split("\n").map((s) => s.trim()).filter(Boolean);
  if (!queries.length) {
    setStatus("Add at least one query line.", "err");
    return;
  }
  const r = await chrome.runtime.sendMessage({ action: "runQueue", queries, config: currentConfig() }).catch(() => null);
  if (r && r.ok) {
    setStatus("Batch started (" + r.total + " queries).", "ok");
    if (els.btnCancelQueue) els.btnCancelQueue.disabled = false;
    startPolling();
  } else {
    setStatus(r && r.reason === "queue-running" ? "A batch is already running." : "Failed to start batch.", "err");
  }
}

async function cancelBatch() {
  await chrome.runtime.sendMessage({ action: "cancelQueue" }).catch(() => {});
  setStatus("Batch cancelled.");
  refresh();
}

function normalizeDirectUrl(input) {
  const s = input.trim();
  if (/^https?:\/\//i.test(s)) return s;
  if (/^1s0x[0-9a-f]+:0x[0-9a-f]+$/i.test(s)) return "https://www.google.com/maps/place/?ftid=" + s;
  if (/^0x[0-9a-f]+:0x[0-9a-f]+$/i.test(s)) return "https://www.google.com/maps/place/?ftid=" + s;
  if (/^\d+$/.test(s)) return "https://www.google.com/maps?cid=" + s;
  return s;
}

async function startImport() {
  saveSettings();
  const urls = (els.directUrls ? els.directUrls.value : "").split("\n").map(normalizeDirectUrl).filter((s) => s);
  if (!urls.length) {
    setStatus("Paste place URLs or IDs first.", "err");
    return;
  }
  const cfg = Object.assign({}, currentConfig(), { mode: "direct", urls });
  setStatus("Importing " + urls.length + " places…", "ok");
  try {
    await chrome.runtime.sendMessage({ action: "runImport", config: cfg });
  } catch (e) {}
  if (els.btnStart) els.btnStart.disabled = true;
  if (els.btnStop) els.btnStop.disabled = false;
  startPolling();
}

// ---------- export ----------
function pickColumns(lead, cols) {
  const out = {};
  for (const [, key] of cols) {
    let v = lead[key];
    if (Array.isArray(v)) v = v.join("; ");
    out[key] = v == null ? "" : v;
  }
  return out;
}

function applyFilters(leads) {
  const minScore = Number(els.minLeadScore ? els.minLeadScore.value : 0) || 0;
  const minAge = Number(els.minBusinessAge ? els.minBusinessAge.value : 0) || 0;
  const minRating = parseFloat(els.minRating ? els.minRating.value : 0) || 0;
  const minReviews = parseInt(els.minReviews ? els.minReviews.value : 0) || 0;
  const opp = els.filterOpportunity ? els.filterOpportunity.value : "all";
  const agePreset = els.filterAgePreset ? els.filterAgePreset.value : "all";
  const webStatus = els.filterWebsiteStatus ? els.filterWebsiteStatus.value : "all";
  const sortOrder = els.sortOrder ? els.sortOrder.value : "score_desc";
  const leadSourceScope = els.filterLeadSource ? els.filterLeadSource.value : "all";

  const res = leads.filter((l) => {
    if (typeof scoreLead === "function" && (l.leadScore == null || l.leadScore === undefined)) {
      scoreLead(l);
    }
    if (minScore > 0 && (Number(l.leadScore) || 0) < minScore) return false;
    if (minAge > 0 && (Number(l.businessAge) || 0) < minAge) return false;
    if (minRating > 0 && (parseFloat(l.rating) || 0) < minRating) return false;
    if (minReviews > 0 && (parseInt(l.reviews) || 0) < minReviews) return false;

    // Target Lead Source Scope Filter
    if (leadSourceScope !== "all") {
      const mapsUrl = String(l.mapsUrl || l.website || "").toLowerCase();
      const queryStr = String(l.query || "").toLowerCase();
      const tagsStr = Array.isArray(l.tags) ? l.tags.join(" ") : String(l.tags || "");

      const isMaps = mapsUrl.includes("google.com/maps") || queryStr.includes("maps") || tagsStr.includes("Google Maps");
      const isLinkedIn = mapsUrl.includes("linkedin.com") || queryStr.includes("linkedin") || tagsStr.includes("LinkedIn");
      const isUniversal = tagsStr.includes("Web Page") || queryStr.includes("web extractor") || (!isMaps && !isLinkedIn);

      if (leadSourceScope === "maps" && !isMaps) return false;
      if (leadSourceScope === "linkedin" && !isLinkedIn) return false;
      if (leadSourceScope === "universal" && !isUniversal) return false;
    }

    // Business Age Presets
    const bAge = Number(l.businessAge) || 0;
    if (agePreset === "old_10" && bAge < 10) return false;
    if (agePreset === "old_5" && bAge < 5) return false;
    if (agePreset === "new_2" && (bAge > 2 || bAge === 0)) return false;
    if (agePreset === "new_1" && (bAge > 1 || bAge === 0)) return false;

    // Website Status Filter
    if (webStatus === "has_web" && !l.website) return false;
    if (webStatus === "no_web" && l.website) return false;

    // Opportunity Filter
    if (opp !== "all") {
      const flags = Array.isArray(l.opportunityFlags) ? l.opportunityFlags.join(" ") : String(l.opportunityFlags || "");
      if (opp === "unclaimed" && (!l.claimed || /unclaimed/i.test(String(l.claimed)) || flags.includes("Unclaimed"))) { /* match */ }
      else if (opp === "nowebsite" && !l.website) { /* match */ }
      else if (opp === "nobooking" && !l.bookingLink && !l.reservationLink) { /* match */ }
      else if (opp === "lowreviews" && (parseInt(String(l.reviews || "").replace(/[^\d]/g, ""), 10) || 0) < 15) { /* match */ }
      else if (opp === "lowrating" && (parseFloat(l.rating) || 0) < 4.0) { /* match */ }
      else return false;
    }

    // LinkedIn-Specific Criteria
    if (leadSourceScope === "linkedin" || (l.leadSource === "LinkedIn")) {
      if (els.filterLinkedInRole && els.filterLinkedInRole.value.trim()) {
        const rkw = els.filterLinkedInRole.value.toLowerCase().trim();
        const role = String(l.category || l.name || "").toLowerCase();
        if (!role.includes(rkw)) return false;
      }
      if (els.filterLinkedInCompany && els.filterLinkedInCompany.value.trim()) {
        const ckw = els.filterLinkedInCompany.value.toLowerCase().trim();
        const comp = String(l.address || l.sourceDomain || "").toLowerCase();
        if (!comp.includes(ckw)) return false;
      }
      if (els.filterLinkedInGrade && els.filterLinkedInGrade.value !== "all") {
        const grade = String(l.leadGrade || "D").toUpperCase();
        if (els.filterLinkedInGrade.value === "top" && !["A+", "A"].includes(grade)) return false;
        if (els.filterLinkedInGrade.value === "b" && !["A+", "A", "B"].includes(grade)) return false;
      }
      if (els.filterLinkedInEmail && els.filterLinkedInEmail.checked && !(l.email || l.email2 || l.email3)) return false;
      if (els.filterLinkedInPhone && els.filterLinkedInPhone.checked && !l.phone) return false;
    }

    // Universal Extractor-Specific Criteria
    if (leadSourceScope === "universal" || (l.leadSource === "Universal Web")) {
      if (els.filterUniversalSchema && els.filterUniversalSchema.value !== "all") {
        const schema = String(l.category || "").toLowerCase();
        if (!schema.includes(els.filterUniversalSchema.value.toLowerCase())) return false;
      }
      if (els.filterUniversalPixel && els.filterUniversalPixel.value !== "all") {
        const pixels = String(l.pixels || l.cms || l.analytics || "").toLowerCase();
        if (els.filterUniversalPixel.value === "pixel" && !pixels.includes("pixel")) return false;
        if (els.filterUniversalPixel.value === "analytics" && !pixels.includes("analytics")) return false;
        if (els.filterUniversalPixel.value === "cms" && !/wordpress|shopify|wix|squarespace|webflow/i.test(pixels)) return false;
      }
      if (els.filterUniversalContactPage && els.filterUniversalContactPage.checked && !/contact|about/i.test(l.sourceUrl || l.website || "")) return false;
    }

    if (els.requireWebsite && els.requireWebsite.checked && !l.website) return false;
    if (els.requirePhone && els.requirePhone.checked && !l.phone) return false;
    if (els.requireEmail && els.requireEmail.checked && !(l.email || l.email2 || l.email3)) return false;
    if (els.requirePixel && els.requirePixel.checked && (!l.pixels || !String(l.pixels).trim())) return false;
    if (els.requireClaimed && els.requireClaimed.checked && !l.claimed) return false;
    if (els.onlyOperational && els.onlyOperational.checked && /closed/i.test(l.status || "")) return false;
    return true;
  });

  // Sorting
  res.sort((a, b) => {
    if (sortOrder === "score_desc") return (b.leadScore || 0) - (a.leadScore || 0);
    if (sortOrder === "age_desc") return (b.businessAge || 0) - (a.businessAge || 0);
    if (sortOrder === "age_asc") return (a.businessAge || 0) - (b.businessAge || 0);
    if (sortOrder === "rating_desc") return (parseFloat(b.rating) || 0) - (parseFloat(a.rating) || 0);
    if (sortOrder === "reviews_desc") return (parseInt(b.reviews) || 0) - (parseInt(a.reviews) || 0);
    if (sortOrder === "name_asc") return (a.name || "").localeCompare(b.name || "");
    return 0;
  });

  return res;
}

function dedupeLeads(leads) {
  const seen = new Set();
  const out = [];
  for (const l of leads) {
    const k = l.placeId || l.mapsUrl || (l.name + "|" + l.address);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(l);
  }
  return out;
}

function csvCell(value) {
  const s = String(value == null ? "" : value);
  return '"' + s.replace(/"/g, '""') + '"';
}

async function exportData() {
  saveSettings();
  const d = await chrome.storage.local.get("gm_leads");
  let leads = d.gm_leads || [];
  leads = applyFilters(leads);
  if (els.dedupe && els.dedupe.checked) leads = dedupeLeads(leads);

  if (!leads.length) {
    setStatus("No leads match after filters.", "err");
    return;
  }

  const cols = selectedColumns();
  const fmt = els.exportFormat ? els.exportFormat.value : "csv";
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  let blob, mime, filename;

  if (fmt === "gsheet") {
    let webhookUrl = els.webhookUrl ? els.webhookUrl.value.trim() : "";
    if (!webhookUrl || !/^https?:\/\//i.test(webhookUrl)) {
      webhookUrl = prompt("Enter your Google Apps Script / Webhook URL:\n\n(Tip: In Google Sheet -> Extensions -> Apps Script -> Deploy as Web App)", webhookUrl || "");
      if (!webhookUrl) return;
    }

    setStatus("Syncing leads to Google Sheets...", "ok");
    const headers = cols.map((c) => c[0]);
    const rows = leads.map((l) => {
      const picked = pickColumns(l, cols);
      return cols.map((c) => picked[c[1]]);
    });

    try {
      await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ action: "appendLeads", headers: headers, rows: rows, count: leads.length })
      });
      setStatus(`Exported ${leads.length} leads to Google Sheets!`, "ok");
      alert(`Successfully synced ${leads.length} leads directly to Google Sheets!`);
    } catch (e) {
      setStatus("Google Sheets Sync failed: " + e.message, "err");
      alert("Failed to sync to Google Sheets: " + e.message);
    }
    return;
  }

  if (fmt === "json") {
    const obj = leads.map((l) => pickColumns(l, cols));
    blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    mime = "application/json";
    filename = "gm-leads-" + stamp + ".json";
  } else if (fmt === "xlsx" && typeof XLSX !== "undefined" && XLSX.utils) {
    try {
      const rows = [cols.map((c) => c[0])];
      for (const l of leads) {
        const picked = pickColumns(l, cols);
        rows.push(cols.map((c) => picked[c[1]]));
      }
      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws["!cols"] = cols.map((c) => ({ wch: Math.max(12, c[0].length + 4) }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Leads");
      const arr = XLSX.write(wb, { bookType: "xlsx", type: "array" });
      blob = new Blob([arr], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      filename = "gm-leads-" + stamp + ".xlsx";
    } catch (e) {
      console.warn("XLSX export fallback:", e.message);
      const lines = [cols.map((c) => csvCell(c[0])).join(",")];
      for (const l of leads) {
        const picked = pickColumns(l, cols);
        lines.push(cols.map((c) => csvCell(picked[c[1]])).join(","));
      }
      blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv" });
      mime = "text/csv";
      filename = "gm-leads-" + stamp + ".csv";
    }
  } else {
    const lines = [cols.map((c) => csvCell(c[0])).join(",")];
    for (const l of leads) {
      const picked = pickColumns(l, cols);
      lines.push(cols.map((c) => csvCell(picked[c[1]])).join(","));
    }
    blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv" });
    mime = "text/csv";
    filename = "gm-leads-" + stamp + ".csv";
  }

  const url = URL.createObjectURL(blob);
  try {
    await chrome.downloads.download({ url, filename, saveAs: true });
    setStatus("Exported " + leads.length + " leads (" + fmt.toUpperCase() + ").", "ok");
  } catch (e) {
    setStatus("Download failed: " + e.message, "err");
  }
}

async function sendWebhook() {
  if (!els.webhookUrl) return;
  const url = els.webhookUrl.value.trim();
  if (!/^https?:\/\//i.test(url)) {
    setStatus("Enter a valid webhook URL.", "err");
    return;
  }
  const r = await chrome.runtime.sendMessage({ action: "webhook", url }).catch(() => null);
  if (r && r.ok) setStatus("Sent to webhook (HTTP " + r.status + ").", "ok");
  else setStatus("Webhook failed" + (r && r.status ? " (HTTP " + r.status + ")" : "") + ".", "err");
}

async function exportMap() {
  const d = await chrome.storage.local.get("gm_leads");
  let leads = applyFilters(d.gm_leads || []);
  if (els.dedupe && els.dedupe.checked) leads = dedupeLeads(leads);
  if (!leads.length) {
    setStatus("No leads with coordinates to map.", "err");
    return;
  }
  const html = buildMapHtml(leads);
  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  try {
    await chrome.downloads.download({ url, filename: "gm-leads-map-" + stamp + ".html", saveAs: true });
    setStatus("Map exported.", "ok");
  } catch (e) {
    setStatus("Map export failed: " + e.message, "err");
  }
}

function openViewer() {
  chrome.tabs.create({ url: chrome.runtime.getURL("viewer.html") });
}

// ---------- data ----------
async function clearData() {
  await chrome.storage.local.remove(["gm_leads", "gm_leads_maps", "gm_leads_linkedin", "gm_leads_universal", "gm_leads_by_domain", "gm_leads_by_source", "gm_seen", "gm_run", "gm_status"]);
  await chrome.runtime.sendMessage({ action: "cancelQueue" }).catch(() => {});
  refresh();
  setStatus("Data cleared.");
}

// ---------- polling ----------
function applyStatus(status) {
  const running = status && status.running;
  if (els.btnStart) els.btnStart.disabled = running;
  if (els.btnStop) els.btnStop.disabled = !running;
  if (running && els.statTarget) {
    els.statTarget.textContent = status.config ? status.config.maxResults : "—";
  }
}

async function refresh() {
  const d = await chrome.storage.local.get(["gm_leads", "gm_status", "gm_queue", "gm_log"]);
  const leads = d.gm_leads || [];
  let status = d.gm_status || null;
  const queue = d.gm_queue || null;

  // Score any leads that don't have leadScore yet
  let updatedStorage = false;
  if (typeof scoreLead === "function") {
    for (const l of leads) {
      if (l.leadScore == null || l.leadScore === undefined) {
        scoreLead(l);
        updatedStorage = true;
      }
    }
    if (updatedStorage) {
      chrome.storage.local.set({ gm_leads: leads });
    }
  }

  function purgeOldLogs(logArr) {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    return (logArr || []).filter((item) => {
      if (!item || !item.t) return false;
      const t = new Date(item.t).getTime();
      return !isNaN(t) && t >= cutoff;
    });
  }

  if (els.debugLog) {
    const filterVal = els.logFilter ? els.logFilter.value : "all";
    const rawLogs = purgeOldLogs(d.gm_log || []);
    if (rawLogs.length !== (d.gm_log || []).length) {
      chrome.storage.local.set({ gm_log: rawLogs });
    }

    const filteredLogs = rawLogs.filter((e) => {
      if (filterVal === "error") return e.type === "error";
      if (filterVal === "warn") return e.type === "warn" || e.type === "error";
      if (filterVal === "info") return e.type === "info";
      return true;
    });

    if (els.logBadge) els.logBadge.textContent = filteredLogs.length + " Logs";

    els.debugLog.value = filteredLogs.length
      ? filteredLogs.map((e) => {
          const time = (e.t || "").slice(11, 19);
          const tag = e.type === "error" ? "🚨 ERROR" : e.type === "warn" ? "⚠️ WARN" : "ℹ️ INFO";
          return `${time} [${tag}] ${e.text}`;
        }).join("\n")
      : "No log activity within the last 24 hours. Extraction events stream live here.";

    els.debugLog.scrollTop = els.debugLog.scrollHeight;
  }

  const filtered = applyFilters(leads);
  if (els.countLeads) els.countLeads.textContent = leads.length;
  if (els.exportCount) els.exportCount.textContent = filtered.length;

  if (els.previewTableBody) {
    if (leads.length === 0) {
      els.previewTableBody.innerHTML = `<tr><td colspan="4" style="padding: 12px; text-align: center; color: #94a3b8;">No leads extracted yet. Click Start Extraction above.</td></tr>`;
    } else {
      const recent = leads.slice(-6).reverse();
      els.previewTableBody.innerHTML = recent.map((l) => {
        const name = (l.name || "Unnamed").slice(0, 24);
        const phone = l.phone || "—";
        const rating = l.rating ? `⭐ ${l.rating}` : "—";
        const scoreVal = l.leadScore != null ? Number(l.leadScore) : 0;
        const color = scoreVal >= 70 ? "#10b981" : scoreVal >= 40 ? "#fb923c" : "#ef4444";
        const score = `<span style="font-weight:700;color:${color}">${scoreVal} (${l.leadGrade || 'D'})</span>`;
        return `
          <tr style="border-bottom: 1px solid #f1f5f9;">
            <td style="padding: 6px 8px; font-weight: 600; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 130px;" title="${l.name || ''}">${name}</td>
            <td style="padding: 6px 8px; color: #475569; font-size: 10px;">${phone}</td>
            <td style="padding: 6px 8px; color: #0f172a;">${rating}</td>
            <td style="padding: 6px 8px;">${score}</td>
          </tr>
        `;
      }).join("");
    }
  }

  // Calculate Lead Scoring Statistics
  if (leads.length > 0) {
    const totalScores = leads.reduce((sum, l) => sum + (Number(l.leadScore) || 0), 0);
    const avgScore = Math.round(totalScores / leads.length);
    const hotLeads = leads.filter((l) => l.leadGrade === "A+" || l.leadGrade === "A").length;
    if (els.statAvgScore) els.statAvgScore.textContent = avgScore + " / 100";
    if (els.statHotLeads) els.statHotLeads.textContent = hotLeads;
  } else {
    if (els.statAvgScore) els.statAvgScore.textContent = "—";
    if (els.statHotLeads) els.statHotLeads.textContent = "0";
  }

  applyStatus(status);

  const pct = status && status.config && status.config.maxResults
    ? Math.min(100, Math.round((leads.length / status.config.maxResults) * 100))
    : leads.length > 0 ? 100 : 0;
  if (els.progressBar) els.progressBar.style.width = pct + "%";

  if (status && status.running) {
    const gridInfo = status.gridQueue ? " · grid queue " + status.gridQueue : "";
    const gridSearchInfo = status.gridSearches > 0
      ? " · search " + status.gridSearches + "/" + (status.gridMaxSearches || "?")
      : "";
    const depthInfo = status.gridDepth > 0 ? " · depth " + status.gridDepth + "/" + (status.gridMaxDepth || "?") : "";
    const feedInfo = status.feedCards ? " · " + status.feedCards + " in feed" : "";
    const processedInfo = status.processedCount ? " · " + status.processedCount + " processed" : "";
    setStatus(
      "Scraping (" + (status.mode || "search") + ")… " + leads.length + "/" + (status.config ? status.config.maxResults : "?") +
      gridInfo + gridSearchInfo + depthInfo + feedInfo + processedInfo,
      "ok"
    );
  } else {
    setStatus("Idle. " + leads.length + " leads ready to export.");
  }

  const enrich = status && status.enrich;
  if (els.enrichRunLine) {
    if (enrich && enrich.running) {
      els.enrichRunLine.textContent = "Enriching websites… " + enrich.done + "/" + enrich.total;
    } else if (enrich && enrich.done && !enrich.running) {
      els.enrichRunLine.textContent = "Enrichment finished: " + enrich.done + " websites processed.";
    } else {
      els.enrichRunLine.textContent = "";
    }
  }

  if (els.queueLine) {
    if (queue && queue.active) {
      els.queueLine.textContent = "Batch: query " + (queue.index + 1) + "/" + queue.queries.length + " — " + (queue.queries[queue.index] || "");
      if (els.btnCancelQueue) els.btnCancelQueue.disabled = false;
    } else {
      els.queueLine.textContent = "";
      if (els.btnCancelQueue) els.btnCancelQueue.disabled = true;
    }
  }
}

function startPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(refresh, 1200);
}

// ---------- init ----------
function isLinkedInTab(tab) {
  return tab && /^https:\/\/(www\.)?linkedin\.com\//i.test(tab.url || "");
}

function switchTab(tabId) {
  document.querySelectorAll(".tab-btn").forEach((b) => {
    if (b.getAttribute("data-tab") === tabId) b.classList.add("active");
    else b.classList.remove("active");
  });
  document.querySelectorAll(".tab-content").forEach((c) => {
    if (c.id === tabId) c.classList.add("active");
    else c.classList.remove("active");
  });
}

function setupTabs() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tabId = btn.getAttribute("data-tab");
      switchTab(tabId);
    });
  });
}

async function startLinkedInScraping() {
  saveSettings();
  const query = (els.linkedinQuery ? els.linkedinQuery.value : "").trim() || "LinkedIn Search";
  const cfg = {
    maxResults: (els.linkedinMaxResults ? Number(els.linkedinMaxResults.value) : 50) || 50,
    scrollPause: (els.linkedinScrollPause ? Number(els.linkedinScrollPause.value) : 1200) || 1200,
    query: query,
    mode: "linkedin",
  };
  const tab = await getActiveTab();

  if (tab && isLinkedInTab(tab)) {
    await ensureContentScript(tab.id, "linkedinContent.js");
    const reply = await sendToTab(tab.id, { action: "start", config: cfg }, 10);
    if (reply && reply.reason === "already-running") setStatus("LinkedIn scrape is already running.");
    else if (reply) setStatus("LinkedIn scraping started…", "ok");
    else setStatus("Failed to start LinkedIn scrape.", "err");
  } else {
    setStatus("Please open a LinkedIn search page tab first.", "err");
  }
  if (els.btnStart) els.btnStart.disabled = true;
  if (els.btnStop) els.btnStop.disabled = false;
  startPolling();
}

async function analyzePageIntel() {
  const tab = await getActiveTab();
  if (!tab || !tab.url || !/^https?:\/\//i.test(tab.url) || isMapsTab(tab) || isLinkedInTab(tab)) {
    if (els.pageTitleChip) els.pageTitleChip.textContent = "Open any web page (e.g. Crunchbase, Yelp, site)";
    return;
  }

  try {
    await ensureContentScript(tab.id, "universalExtractor.js");
    const reply = await sendToTab(tab.id, { action: "analyzePage" }, 3).catch(() => null);

    if (reply && reply.ok && reply.analysis) {
      const a = reply.analysis;
      if (els.pageTitleChip) els.pageTitleChip.textContent = a.pageTitle ? "Page: " + a.pageTitle.slice(0, 50) : a.domain;
      if (els.intelEmails) els.intelEmails.textContent = a.emails ? a.emails.length : 0;
      if (els.intelPhones) els.intelPhones.textContent = a.phones ? a.phones.length : 0;
      if (els.intelSocial) els.intelSocial.textContent = a.socialLinks ? Object.keys(a.socialLinks).length : 0;
      if (els.intelCards) els.intelCards.textContent = (a.schemaEntities ? a.schemaEntities.length : 0) + (a.directoryItemsCount || 0);
    }
  } catch (e) {
    console.warn("analyzePageIntel error:", e.message);
  }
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

  if (seenArr) payload.gm_seen = seenArr;
  await chrome.storage.local.set(payload);
}

async function extractUniversalPageLeads() {
  const tab = await getActiveTab();
  if (!tab) return;

  setStatus("Analyzing & extracting page leads...", "ok");
  try {
    await ensureContentScript(tab.id, "universalExtractor.js");
    const reply = await sendToTab(tab.id, { action: "extractUniversalLeads" }, 15);
    if (reply && reply.ok) {
      const extractedCount = reply.totalExtracted || (reply.leads ? reply.leads.length : 0);

      if (reply.leads && reply.leads.length > 0) {
        const d = await chrome.storage.local.get(["gm_leads", "gm_seen"]);
        const existingLeads = d.gm_leads || [];
        const seenArr = d.gm_seen || [];
        let added = 0;

        for (const lead of reply.leads) {
          const key = lead.placeId || lead.website || lead.name;
          if (!seenArr.includes(key)) {
            seenArr.push(key);
            existingLeads.push(lead);
            added++;
          }
        }
        if (added > 0) {
          await saveLeadsWithSegmentation(existingLeads, seenArr);
        }
      }

      setStatus(`Successfully extracted ${extractedCount} leads!`, "ok");
      await refresh();
    } else {
      setStatus("Failed to extract page leads.", "err");
    }
  } catch (e) {
    setStatus("Error running page extractor: " + e.message, "err");
  }
}

async function detectTab() {
  try {
    const tab = await getActiveTab();
    switchTab("tab-maps");
    if (tab && isMapsTab(tab)) {
      const q = queryFromUrl(tab.url);
      if (q && els.query && !els.query.value) els.query.value = q;
      setConn("Connected to Google Maps", "ok");
    } else {
      setConn("Google Maps & SERP Extractor Ready", "ok");
    }
  } catch (e) {
    setConn("Google Maps & SERP Extractor Ready", "ok");
  }
}

async function testLLMBrain() {
  saveSettings();
  setStatus("Testing AI Brain connection...", "ok");
  const options = {
    llmProvider: els.llmProvider ? els.llmProvider.value : "groq",
    llmApiKey: (els.llmApiKey && els.llmApiKey.value.trim()) || "",
    llmModel: (els.llmModel && els.llmModel.value.trim()) || "llama-3.3-70b-versatile",
    llmBaseUrl: (els.llmBaseUrl && els.llmBaseUrl.value.trim()) || "https://api.groq.com/openai/v1/chat/completions",
  };

  const sampleLead = {
    name: "Apex Plumbing Solutions",
    category: "Plumber",
    rating: "4.8",
    reviews: "120",
    website: "http://apexplumbingaustin.com",
    address: "Austin, TX",
    opportunityFlags: ["No Booking Link"],
  };

  try {
    const res = await evaluateWithLLMBrain(sampleLead, options);
    if (res && (res.llmScore || res.outreachPitch)) {
      setStatus(`AI Brain Active! (${options.llmModel}): Score ${res.llmScore || 90}`, "ok");
    } else {
      setStatus("AI Brain Test failed. Check API Key.", "err");
    }
  } catch (e) {
    setStatus("AI Brain Error: " + e.message, "err");
  }
}

async function testNeonDB() {
  saveSettings();
  const connStr = els.neonConnectionString ? els.neonConnectionString.value.trim() : "";
  if (!connStr) {
    setStatus("Paste NeonDB connection string first.", "err");
    return;
  }
  setStatus("Testing NeonDB connection & initializing table...", "ok");
  const r = await chrome.runtime.sendMessage({ action: "testNeonConnection", connStr }).catch(() => null);
  if (r && r.ok) {
    setStatus(r.message || "NeonDB Connected & Schema Ready!", "ok");
  } else {
    setStatus("NeonDB Error: " + (r ? r.error : "Connection failed"), "err");
  }
}

async function syncNeonDB() {
  saveSettings();
  const connStr = els.neonConnectionString ? els.neonConnectionString.value.trim() : "";
  if (!connStr) {
    setStatus("Paste NeonDB connection string first.", "err");
    return;
  }
  setStatus("Syncing leads to NeonDB...", "ok");
  const r = await chrome.runtime.sendMessage({ action: "syncNeonNow", connStr }).catch(() => null);
  if (r && r.ok) {
    setStatus(`Synced ${r.syncedCount || 0} leads to NeonDB!`, "ok");
  } else {
    setStatus("NeonDB Sync Error: " + (r ? r.error : "Sync failed"), "err");
  }
}

async function purgeNeonDB() {
  saveSettings();
  const days = els.neonRetentionDays ? Number(els.neonRetentionDays.value) : 3;
  if (!confirm(`Purge leads older than ${days} days from NeonDB and local storage?`)) return;
  setStatus(`Purging leads older than ${days} days...`, "ok");
  const r = await chrome.runtime.sendMessage({ action: "purgeNeonNow", days }).catch(() => null);
  if (r && r.ok) {
    setStatus(r.message || `Purged leads older than ${days} days!`, "ok");
    refresh();
  } else {
    setStatus("NeonDB Purge Error: " + (r ? r.error : "Purge failed"), "err");
  }
}

function updateSourceFilterPanels() {
  const src = els.filterLeadSource ? els.filterLeadSource.value : "all";
  if (els.panelFilterMaps) els.panelFilterMaps.style.display = (src === "maps" || src === "all") ? "block" : "none";
  if (els.panelFilterLinkedin) els.panelFilterLinkedin.style.display = (src === "linkedin") ? "block" : "none";
  if (els.panelFilterUniversal) els.panelFilterUniversal.style.display = (src === "universal") ? "block" : "none";
}

function bindEvents() {
  setupTabs();
  if (els.filterLeadSource) {
    els.filterLeadSource.addEventListener("change", () => {
      updateSourceFilterPanels();
      saveSettings();
      refresh();
    });
  }
  if (els.btnStart) els.btnStart.addEventListener("click", startScraping);
  if (els.btnStartLinkedIn) els.btnStartLinkedIn.addEventListener("click", startLinkedInScraping);
  if (els.btnExtractUniversal) els.btnExtractUniversal.addEventListener("click", extractUniversalPageLeads);
  if (els.btnExportUniversalCSV) {
    els.btnExportUniversalCSV.addEventListener("click", () => {
      if (els.exportFormat) els.exportFormat.value = "csv";
      exportData();
    });
  }
  if (els.btnExportUniversalXLSX) {
    els.btnExportUniversalXLSX.addEventListener("click", () => {
      if (els.exportFormat) els.exportFormat.value = "xlsx";
      exportData();
    });
  }
  if (els.btnViewerUniversal) els.btnViewerUniversal.addEventListener("click", openViewer);
  if (els.btnTestLLM) els.btnTestLLM.addEventListener("click", testLLMBrain);
  if (els.btnTestNeon) els.btnTestNeon.addEventListener("click", testNeonDB);
  if (els.btnSyncNeon) els.btnSyncNeon.addEventListener("click", syncNeonDB);
  if (els.btnPurgeNeon) els.btnPurgeNeon.addEventListener("click", purgeNeonDB);
  if (els.btnStop) els.btnStop.addEventListener("click", stopScraping);
  if (els.btnEnrich) els.btnEnrich.addEventListener("click", enrichNow);
  if (els.btnExport) els.btnExport.addEventListener("click", exportData);
  if (els.btnMap) els.btnMap.addEventListener("click", exportMap);
  if (els.btnViewer) els.btnViewer.addEventListener("click", openViewer);
  if (els.btnOpenFullViewer) els.btnOpenFullViewer.addEventListener("click", openViewer);
  if (els.btnFooterViewer) els.btnFooterViewer.addEventListener("click", openViewer);
  if (els.btnDownload) els.btnDownload.addEventListener("click", () => {
    const template = getSelectedTemplate();
    exportData(null, template);
  });
  if (els.btnWebhook) els.btnWebhook.addEventListener("click", sendWebhook);
  if (els.btnQueue) els.btnQueue.addEventListener("click", startBatch);
  if (els.btnCancelQueue) els.btnCancelQueue.addEventListener("click", cancelBatch);
  if (els.btnImport) els.btnImport.addEventListener("click", startImport);
  if (els.btnClear) els.btnClear.addEventListener("click", clearData);
  if (els.btnCopyLogs) {
    els.btnCopyLogs.addEventListener("click", () => {
      if (!els.debugLog || !els.debugLog.value) return;
      navigator.clipboard.writeText(els.debugLog.value).then(() => {
        setStatus("Logs copied to clipboard!", "ok");
      }).catch(() => {});
    });
  }
  if (els.btnClearLogs) {
    els.btnClearLogs.addEventListener("click", () => {
      chrome.storage.local.set({ gm_log: [] }, () => {
        refresh();
        setStatus("Logs cleared.", "ok");
      });
    });
  }
  if (els.logFilter) {
    els.logFilter.addEventListener("change", refresh);
  }
  if (els.alarmFrequency) {
    els.alarmFrequency.addEventListener("change", () => {
      saveSettings();
      chrome.runtime.sendMessage({ action: "setupAlarm", frequency: els.alarmFrequency.value });
    });
  }
  const settingsFields = [
    "query", "maxResults", "scrollPause", "gridSweep", "gridMaxDepth", "gridMaxSearches",
    "startPage", "pageSize", "collectReviews", "maxReviews", "linkedinQuery", "linkedinMaxResults", "linkedinScrollPause",
    "enrichAfter", "workers", "minRating", "minReviews", "requireWebsite", "requirePhone",
    "requireEmail", "requireClaimed", "onlyOperational", "exportFormat", "dedupe", "webhookUrl",
    "batchQueries", "directUrls", "llmProvider", "llmApiKey", "llmModel", "llmBaseUrl",
    "neonConnectionString", "neonRetentionDays", "neonAutoSync", "neonAutoPurge",
    "filterLinkedInRole", "filterLinkedInCompany", "filterLinkedInGrade", "filterLinkedInEmail",
    "filterLinkedInPhone", "filterUniversalSchema", "filterUniversalPixel", "filterUniversalContactPage"
  ];
  settingsFields.forEach((id) => {
    const el = $(id);
    if (el) el.addEventListener("change", saveSettings);
  });
}

(async function init() {
  buildColsBox();
  bindEvents();
  loadSettings(async () => {
    updateSourceFilterPanels();
    await detectTab();
    refresh();
  });
})();