(() => {
  "use strict";

  if (window.__linkedinExtractorLoaded) return;
  window.__linkedinExtractorLoaded = true;

  const K_LEADS = "gm_leads";
  const K_RUN = "gm_run_linkedin";
  const K_SEEN = "gm_seen";
  const K_STATUS = "gm_status";

  const DEFAULT_CONFIG = {
    maxResults: 50,
    scrollPause: 1200,
  };

  const state = {
    running: false,
    stopRequested: false,
    config: Object.assign({}, DEFAULT_CONFIG),
    query: "",
    processed: new Set(),
    collectedCount: 0,
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function $(sel, root = document) {
    return root.querySelector(sel);
  }
  function $all(sel, root = document) {
    return Array.from(root.querySelectorAll(sel));
  }
  function textOf(el) {
    if (!el) return "";
    return (el.textContent || "").replace(/\s+/g, " ").trim();
  }

  function logMsg(type, text) {
    try {
      chrome.storage.local.get("gm_log", (d) => {
        const arr = ((d && d.gm_log) || []).slice(-199);
        arr.push({ t: new Date().toISOString(), type: "[LinkedIn] " + type, text: String(text).slice(0, 300) });
        chrome.storage.local.set({ gm_log: arr });
      });
    } catch (e) {}
  }

  // ---------- LinkedIn DOM Card Parsers ----------
  function getLinkedInCards() {
    const cards = [];
    const seen = new Set();

    // 1. Standard Search Results (People / Company cards)
    const resultList = $all("li.reusable-search__result-container, div.search-results-container li, li.search-result, div.entity-result");
    for (const container of resultList) {
      // Find main link (profile link or company link)
      const linkEl = $("a.app-aware-link[href*='/in/'], a.app-aware-link[href*='/company/'], a[href*='/in/'], a[href*='/company/']", container);
      if (!linkEl) continue;
      const href = (linkEl.href || "").split("?")[0];
      if (!href || seen.has(href)) continue;
      seen.add(href);

      cards.push({ container, linkEl, href });
    }

    // 2. Sales Navigator Search Results
    if (!cards.length) {
      const salesCards = $all("li._result-item_12z9ec, li[data-id], div.search-results__result-item");
      for (const container of salesCards) {
        const linkEl = $("a[href*='/sales/lead/'], a[href*='/sales/company/'], a[href*='/in/'], a[href*='/company/']", container);
        if (!linkEl) continue;
        const href = (linkEl.href || "").split("?")[0];
        if (!href || seen.has(href)) continue;
        seen.add(href);

        cards.push({ container, linkEl, href });
      }
    }

    return cards;
  }

  function parseLinkedInCard(card) {
    const c = card.container;

    // Name
    let name = textOf($(".entity-result__title-text a span[aria-hidden='true'], .entity-result__title-text a, a[data-anonymize='person-name'], .actor-name", c));
    if (!name) {
      const titleLink = $("a.app-aware-link, a[href*='/in/'], a[href*='/company/']", c);
      if (titleLink) name = textOf(titleLink).split("\n")[0];
    }
    // Clean up name (remove connection degree like "• 2nd")
    name = name.replace(/\s*•\s*(?:1st|2nd|3rd\+?).*/i, "").trim();

    // Headline / Job Title / Category
    const category = textOf($(".entity-result__primary-subtitle, .entity-result__summary, div[data-anonymize='headline'], .sub-title", c));

    // Location / Address
    const address = textOf($(".entity-result__secondary-subtitle, div[data-anonymize='location'], .location", c));

    // Connection degree / rating placeholder
    const degreeText = textOf($(".entity-result__badge-text, span.image-badge-text, .dist-badge", c));
    const rating = degreeText || "LinkedIn Lead";

    // Current Company
    let company = "";
    const summaryText = textOf($(".entity-result__summary, p.entity-result__summary", c));
    const compMatch = summaryText.match(/(?:at|@)\s+([^•\n.]+)/i);
    if (compMatch) company = compMatch[1].trim();

    // Extract email or website from summary text if present
    let email = "";
    const emailMatch = (summaryText + " " + category).match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    if (emailMatch) email = emailMatch[0];

    let website = "";
    const webMatch = (summaryText + " " + category).match(/https?:\/\/[^\s]+/);
    if (webMatch) website = webMatch[0];

    const place = {
      name: name || "LinkedIn Member",
      category: category || "LinkedIn Result",
      rating: rating,
      reviews: "100+ connections",
      address: address,
      phone: "",
      phone2: "",
      phone3: "",
      website: website,
      email: email,
      email2: "",
      email3: "",
      facebook: "",
      instagram: "",
      linkedin: card.href,
      twitter: "",
      youtube: "",
      tiktok: "",
      hours: "",
      priceLevel: "",
      plusCode: "",
      lat: "",
      lng: "",
      placeId: card.href,
      cid: "",
      mapsUrl: card.href,
      status: "Active",
      claimed: "Verified",
      description: summaryText || category,
      photosCount: "1",
      attributes: company ? "Company: " + company : "",
      bookingLink: "",
      menuLink: "",
      reservationLink: "",
      orderLinks: "",
      reviewTags: "",
      topReviews: [],
      websiteTitle: "",
      websiteDescription: "",
      cms: "",
      analytics: "",
      pixels: "",
      contactPageUrl: "",
      businessAge: 0,
      estYear: 0,
      leadScore: 0,
      leadGrade: "D",
      query: state.query || "LinkedIn Search",
      scrapedAt: new Date().toISOString(),
      tags: ["LinkedIn"],
      followUp: "",
      leadSource: "LinkedIn",
      sourceUrl: window.location.href,
      sourceDomain: "linkedin.com",
      sourcePageTitle: document.title,
    };

    if (typeof scoreLead === "function") {
      scoreLead(place);
    }

    return place;
  }

  // ---------- storage ----------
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
  }

  async function pushLead(place) {
    const key = place.placeId || place.linkedin;
    if (!key) return false;

    const d = await chrome.storage.local.get([K_LEADS, K_SEEN]);
    const seenArr = d[K_SEEN] || [];
    if (seenArr.includes(key)) return false;
    seenArr.push(key);
    if (seenArr.length > 20000) seenArr.splice(0, seenArr.length - 20000);

    const leads = d[K_LEADS] || [];
    leads.push(place);
    state.collectedCount = leads.length;
    await saveLeadsWithSegmentation(leads, seenArr);
    saveStatus();
    return true;
  }

  function saveStatus() {
    chrome.storage.local.set({
      [K_STATUS]: {
        running: state.running,
        stopRequested: state.stopRequested,
        mode: "linkedin",
        query: state.query,
        collected: state.collectedCount,
        config: state.config,
        timestamp: Date.now(),
      },
    });
  }

  // ---------- scrolling & pagination ----------
  function scrollFeed() {
    window.scrollTo(0, document.body.scrollHeight || document.documentElement.scrollHeight);
  }

  function findNextPageButton() {
    return $('button[aria-label="Next"], button.artdeco-pagination__button--next, button[aria-label="Next page"]');
  }

  // ---------- main loop ----------
  async function runLoop() {
    logMsg("info", "LinkedIn scraper loop started");

    while (state.running && !state.stopRequested) {
      if (state.config.maxResults && state.collectedCount >= state.config.maxResults) {
        logMsg("info", "max results reached: " + state.collectedCount);
        break;
      }

      scrollFeed();
      await sleep(state.config.scrollPause || 1200);

      const cards = getLinkedInCards().filter((c) => !state.processed.has(c.href));

      if (cards.length === 0) {
        // Try scrolling further
        scrollFeed();
        await sleep(1500);

        const nextBtn = findNextPageButton();
        if (nextBtn && !nextBtn.disabled) {
          logMsg("info", "clicking Next Page button on LinkedIn");
          nextBtn.click();
          await sleep(3000);
          continue;
        } else {
          logMsg("info", "no more cards or next page button available");
          break;
        }
      }

      for (const card of cards) {
        if (!state.running || state.stopRequested) break;
        if (state.config.maxResults && state.collectedCount >= state.config.maxResults) break;

        state.processed.add(card.href);
        try {
          const lead = parseLinkedInCard(card);
          const pushed = await pushLead(lead);
          if (pushed) logMsg("info", "lead saved: " + lead.name);
        } catch (e) {
          logMsg("error", "card parse error: " + e.message);
        }
      }
    }

    await finish();
  }

  async function finish() {
    state.running = false;
    state.stopRequested = false;
    saveStatus();
    logMsg("info", "LinkedIn scrape finished: " + state.collectedCount + " leads collected");
    try {
      await chrome.runtime.sendMessage({
        action: "scrapeDone",
        query: state.query,
        mode: "linkedin",
        collected: state.collectedCount,
      });
    } catch (e) {}
  }

  // ---------- start / stop ----------
  async function start(config) {
    if (state.running) return { ok: false, reason: "already-running" };

    const d = await chrome.storage.local.get(K_LEADS);
    const leads = d[K_LEADS] || [];

    state.running = true;
    state.stopRequested = false;
    state.config = Object.assign({}, DEFAULT_CONFIG, config || {});
    state.query = config.query || "LinkedIn Search";
    state.processed = new Set();
    state.collectedCount = leads.length;

    saveStatus();
    runLoop();
    return { ok: true };
  }

  function stop() {
    state.stopRequested = true;
    state.running = false;
    saveStatus();
    return { ok: true };
  }

  // Keep background worker active during long scrapes
  setInterval(() => {
    if (state.running && !state.stopRequested) {
      chrome.runtime.sendMessage({ action: "keepAlive" }).catch(() => {});
    }
  }, 15000);

  // ---------- messaging Router ----------
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    switch (msg && msg.action) {
      case "ping":
        sendResponse({ pong: true, ok: true, mode: "linkedin" });
        return false;
      case "start":
        start(msg.config)
          .then(sendResponse)
          .catch((e) => sendResponse({ ok: false, error: String(e) }));
        return true;
      case "stop":
        sendResponse(stop());
        return false;
      case "status":
        sendResponse({
          running: state.running,
          collected: state.collectedCount,
          processedCount: state.processed.size,
          mode: "linkedin",
          query: state.query,
          currentUrl: window.location.href,
        });
        return false;
      default:
        sendResponse({ ok: false });
        return false;
    }
  });

  saveStatus();
})();
