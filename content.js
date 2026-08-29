(() => {
  "use strict";

  if (window.__gmExtractorLoaded) return;
  window.__gmExtractorLoaded = true;

// Unique storage namespace per system + query to support multi-system usage
function getStorageNamespace() {
  // Create a system fingerprint from immutable browser characteristics
  const fp = [
    navigator.userAgent.slice(0, 50),
    screen.width + "x" + screen.height,
    navigator.language,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    navigator.hardwareConcurrency || 0,
  ].join("|");
  const systemId = "sys_" + btoa(fp).replace(/[^a-z0-9]/gi, "").slice(0, 16);

  // Query hash for isolation
  const q = state.query || currentQueryFromUrl() || "default";
  const queryHash = btoa(q).replace(/[^a-z0-9]/gi, "").slice(0, 16);

  return `gm_${systemId}_${queryHash}`;
}

const K_LEADS = () => getStorageNamespace() + "_leads";
const K_RUN = () => getStorageNamespace() + "_run";
const K_SEEN = () => getStorageNamespace() + "_seen";
const K_STATUS = () => getStorageNamespace() + "_status";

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

  const state = {
    running: false,
    stopRequested: false,
    config: Object.assign({}, DEFAULT_CONFIG),
    mode: "search",
    query: "",
    currentUrl: "",
    currentCenter: null,
    grid: null,
    directUrls: [],
    processed: new Set(),
    sessionCollected: 0,
    collectedCount: 0,
    pageStartCount: 0,
    feedMaxSeen: 0,
    navigations: 0,
    gridResetCount: 0,
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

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

  // ---------- LIVE IN-PAGE HUD OVERLAY WIDGET ----------
  function injectHudStyles() {
    if (document.getElementById("papaya-hud-styles")) return;
    const style = document.createElement("style");
    style.id = "papaya-hud-styles";
    style.textContent = `
      #papaya-scraper-hud {
        position: fixed;
        bottom: 24px;
        right: 24px;
        z-index: 9999999;
        width: 340px;
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 14px;
        box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.05);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        color: #0f172a;
        padding: 16px;
        box-sizing: border-box;
        transition: all 0.3s ease;
        display: block;
      }
      #papaya-scraper-hud .hud-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 12px;
        padding-bottom: 10px;
        border-bottom: 1px solid #e2e8f0;
      }
      #papaya-scraper-hud .hud-brand {
        display: flex;
        align-items: center;
        gap: 10px;
        font-weight: 800;
        font-size: 15px;
        color: #4f46e5;
      }
      #papaya-scraper-hud .hud-brand::before {
        content: "";
        width: 10px;
        height: 10px;
        background: #4f46e5;
        border-radius: 2px;
        box-shadow: 0 2px 6px rgba(79, 70, 229, 0.3);
      }
      #papaya-scraper-hud .hud-status-badge {
        font-size: 11px;
        font-weight: 700;
        color: #4f46e5;
        background: #eef2ff;
        padding: 4px 10px;
        border-radius: 12px;
        border: 1px solid rgba(79, 70, 229, 0.2);
      }
      #papaya-scraper-hud .hud-stats {
        display: flex;
        gap: 10px;
        margin-bottom: 12px;
      }
      #papaya-scraper-hud .hud-card {
        flex: 1;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 10px;
        padding: 12px 10px;
        text-align: center;
        transition: transform 0.15s ease, box-shadow 0.15s ease;
      }
      #papaya-scraper-hud .hud-card:hover {
        transform: translateY(-2px);
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
      }
      #papaya-scraper-hud .hud-val {
        font-size: 22px;
        font-weight: 800;
        color: #4f46e5;
        letter-spacing: -0.5px;
      }
      #papaya-scraper-hud .hud-val.highlight {
        color: #10b981;
      }
      #papaya-scraper-hud .hud-lbl {
        font-size: 11px;
        color: #64748b;
        margin-top: 4px;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        font-weight: 600;
      }
      #papaya-scraper-hud .hud-current {
        font-size: 12px;
        color: #475569;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        margin-bottom: 10px;
        padding: 8px 12px;
        background: #f1f5f9;
        border-radius: 8px;
        border-left: 3px solid #4f46e5;
      }
      #papaya-scraper-hud .hud-progress-track {
        width: 100%;
        height: 8px;
        background: #e2e8f0;
        border-radius: 4px;
        overflow: hidden;
        margin-bottom: 14px;
      }
      #papaya-scraper-hud .hud-progress-bar {
        height: 100%;
        width: 0%;
        background: linear-gradient(90deg, #4f46e5, #8b5cf6);
        border-radius: 4px;
        transition: width 0.4s ease;
      }
      #papaya-scraper-hud .hud-btn-stop {
        width: 100%;
        padding: 10px 14px;
        font-size: 12px;
        font-weight: 700;
        border: none;
        border-radius: 10px;
        cursor: pointer;
        background: #ef4444;
        color: #ffffff;
        transition: background 0.2s, transform 0.1s;
      }
      #papaya-scraper-hud .hud-btn-stop:hover {
        background: #dc2626;
        transform: translateY(-1px);
      }
      #papaya-scraper-hud .hud-btn-stop:active {
        transform: translateY(0);
      }
    `;
    document.head.appendChild(style);
  }

  function showHud() {
    injectHudStyles();
    let hud = document.getElementById("papaya-scraper-hud");
    if (!hud) {
      hud = document.createElement("div");
      hud.id = "papaya-scraper-hud";
      hud.innerHTML = `
        <div class="hud-header">
          <div class="hud-brand">Papaya GMap Extractor</div>
          <span class="hud-status-badge" id="papaya-hud-status">Scraping Active</span>
        </div>
        <div class="hud-stats">
          <div class="hud-card">
            <div class="hud-val highlight" id="papaya-hud-count">0</div>
            <div class="hud-lbl">Leads Saved</div>
          </div>
          <div class="hud-card">
            <div class="hud-val" id="papaya-hud-target">0</div>
            <div class="hud-lbl">Target Max</div>
          </div>
        </div>
        <div class="hud-current" id="papaya-hud-current">Initializing scraper...</div>
        <div class="hud-progress-track">
          <div class="hud-progress-bar" id="papaya-hud-progress"></div>
        </div>
        <button class="hud-btn-stop" id="papaya-hud-stop">⏹️ Stop Scraping</button>
      `;
      document.body.appendChild(hud);

      const stopBtn = document.getElementById("papaya-hud-stop");
      if (stopBtn) {
        stopBtn.addEventListener("click", () => {
          stop();
          hideHud();
        });
      }
    }
    hud.style.display = "block";
  }

  function updateHud(currentName, count, maxTarget) {
    showHud();
    const countEl = document.getElementById("papaya-hud-count");
    const targetEl = document.getElementById("papaya-hud-target");
    const currentEl = document.getElementById("papaya-hud-current");
    const progressEl = document.getElementById("papaya-hud-progress");
    const statusEl = document.getElementById("papaya-hud-status");

    const currentSession = count != null ? count : (state.sessionCollected || 0);
    const target = maxTarget || state.config.maxResults || 50;

    if (countEl) countEl.textContent = currentSession.toLocaleString();
    if (targetEl) targetEl.textContent = target.toLocaleString();
    if (currentEl) currentEl.textContent = currentName ? "Auditing: " + currentName : "Scanning listings feed...";
    if (statusEl) statusEl.textContent = `Scraping Active (${currentSession}/${target})`;

    if (progressEl && target > 0) {
      const pct = Math.min(100, Math.round((currentSession / target) * 100));
      progressEl.style.width = pct + "%";
    }
  }

  function hideHud(forceHide = false) {
    const hud = document.getElementById("papaya-scraper-hud");
    if (hud) {
      const statusEl = document.getElementById("papaya-hud-status");
      const currentEl = document.getElementById("papaya-hud-current");
      const stopBtn = document.getElementById("papaya-hud-stop");

      if (statusEl) {
        const isComplete = state.config.maxResults && (state.sessionCollected >= state.config.maxResults || state.collectedCount >= state.config.maxResults);
        statusEl.textContent = isComplete ? "Scrape Complete" : (state.stopRequested ? "Stopped by User" : "Finished");
        statusEl.style.color = isComplete ? "#10b981" : "#f59e0b";
      }
      if (currentEl) {
        currentEl.textContent = `Session: ${state.sessionCollected || 0} extracted • Database: ${state.collectedCount} leads.`;
      }
      if (stopBtn) {
        stopBtn.textContent = "✕ Close HUD";
        stopBtn.style.background = "#64748b";
        stopBtn.onclick = () => { if (hud) hud.style.display = "none"; };
      }

      if (forceHide) {
        hud.style.display = "none";
      }
    }
  }

  // ---------- URL helpers ----------
  function normUrl(url) {
    try {
      const u = new URL(url);
      return u.origin + u.pathname;
    } catch (e) {
      return String(url);
    }
  }

  function parseCoordFromUrl(url) {
    const m = String(url).match(/@(-?\d+\.\d+),(-?\d+\.\d+)(?:,(\d+(?:\.\d+)?)z)?/);
    if (m) return { lat: parseFloat(m[1]), lng: parseFloat(m[2]), zoom: m[3] ? parseFloat(m[3]) : 13 };
    const m2 = String(url).match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)(?:!(\d+(?:\.\d+)?)z)?/);
    if (m2) return { lat: parseFloat(m2[1]), lng: parseFloat(m2[2]), zoom: m2[3] ? parseFloat(m2[3]) : 13 };
    return null;
  }

  function extractCenterFromPage() {
    const fromUrl = parseCoordFromUrl(window.location.href);
    if (fromUrl) return fromUrl;
    const meta = $('meta[itemprop="latitude"]');
    const metaLng = $('meta[itemprop="longitude"]');
    if (meta && metaLng) {
      return { lat: parseFloat(meta.content), lng: parseFloat(metaLng.content), zoom: 13 };
    }
    const canvas = $('canvas');
    if (canvas) {
      const lat = canvas.getAttribute("data-lat") || canvas.getAttribute("data-center-lat");
      const lng = canvas.getAttribute("data-lng") || canvas.getAttribute("data-center-lng");
      if (lat && lng) return { lat: parseFloat(lat), lng: parseFloat(lng), zoom: 13 };
    }
    return null;
  }

  function isSerpPage() {
    return /^https:\/\/(www\.)?google\.[a-z.]+\/search/i.test(window.location.href);
  }

  function buildSearchUrl(query, center, zoom) {
    const q = encodeURIComponent(query || "");
    const c = center ? "/" + center.lat + "," + center.lng + "," + (zoom || 13) + "z" : "";
    return "https://www.google.com/maps/search/" + q + c;
  }

  function currentQueryFromUrl() {
    try {
      const u = new URL(window.location.href);
      const m = u.pathname.match(/\/maps\/search\/([^/]+)/);
      if (m) return decodeURIComponent(m[1].replace(/\+/g, " "));
      const q = u.searchParams.get("q");
      if (q) return q;
    } catch (e) {}
    return "";
  }

  function gridStep(zoom, lat) {
    const base = (360 / Math.pow(2, zoom || 13)) * 2;
    const latStep = base;
    const lngStep = (base * 1.2) / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
    return { latStep, lngStep };
  }

  function childGridCenters(center, zoom, depth) {
    const s = gridStep(zoom, center.lat);
    return [
      { lat: center.lat - s.latStep, lng: center.lng - s.lngStep, depth },
      { lat: center.lat + s.latStep, lng: center.lng - s.lngStep, depth },
      { lat: center.lat - s.latStep, lng: center.lng + s.lngStep, depth },
      { lat: center.lat + s.latStep, lng: center.lng + s.lngStep, depth },
    ];
  }

  const centerKey = (c) => c.lat.toFixed(5) + "," + c.lng.toFixed(5);

  // ---------- feed / cards ----------
  function getFeed() {
    return $('div[role="feed"]') ||
           $('div[role="list"]') ||
           $('div.m6QErb[role="feed"]') ||
           $('div.m6QErb') ||
           $('div[class*="m6QErb"]') ||
           $('div[aria-label="Results"]') ||
           $('div[aria-label*="Results" i]') ||
           $('div[jsaction*="feed"]') ||
           $('#search') ||
           $('#rso');
  }

  function getCards() {
    const seen = new Set();
    const cards = [];

    // 1. Google Maps place cards (.Nv2pk or a.hfpxzc or div[role="article"])
    const nv2pkCards = document.querySelectorAll("div.Nv2pk, div[role='article'], div.TFQHme, div[jsaction*='mouseover:pane']");
    if (nv2pkCards.length > 0) {
      for (const cardEl of nv2pkCards) {
        const a = cardEl.querySelector("a.hfpxzc, a[href*='/maps/place/']") || cardEl.querySelector("a[href*='maps/']") || cardEl.querySelector("a");
        if (a) {
          let href = a.href || a.getAttribute("href") || "";
          if (!href) {
            const label = a.getAttribute("aria-label") || textOf(a) || textOf(cardEl.querySelector(".qBF1Pd, .fontHeadlineSmall"));
            if (label && label.length > 2) href = "https://www.google.com/maps/place/?q=" + encodeURIComponent(label);
          }
          if (href && !seen.has(href)) {
            seen.add(href);
            const nameEl = cardEl.querySelector(".qBF1Pd, .fontHeadlineSmall, [class*='title']");
            const name = nameEl ? textOf(nameEl) : "";
            cards.push({ el: a, container: cardEl, href, name });
          }
        }
      }
    }

    // 2. Fallback to standalone place anchors if no containers matched
    if (!cards.length) {
      const elements = document.querySelectorAll("a.hfpxzc, a[class*='hfpxzc'], a[href*='/maps/place/']");
      for (const a of elements) {
        if (!a) continue;
        let href = a.href || a.getAttribute("href") || "";
        if (href && !seen.has(href)) {
          seen.add(href);
          const parentCard = a.closest('.Nv2pk, [role="article"]') || a.parentElement;
          const nameEl = parentCard ? parentCard.querySelector(".qBF1Pd, .fontHeadlineSmall") : null;
          const name = nameEl ? textOf(nameEl) : "";
          cards.push({ el: a, container: parentCard, href, name });
        }
      }
    }

    // 3. Google SERP Local 3-Pack cards (google.com/search)
    if (!cards.length) {
      const serpCards = document.querySelectorAll("div.Vkpfrv, div.rl_item, g-card, div.g, a.rllt9b, div.uE808b, div[data-cid]");
      for (const div of serpCards) {
        const a = div.querySelector("a[href*='/maps/place/'], a[href*='maps.google.com'], a[data-cid]") || div.querySelector("a");
        if (a) {
          const href = a.href || ("https://www.google.com/maps/place/?cid=" + (a.getAttribute("data-cid") || Math.random()));
          if (!seen.has(href)) {
            seen.add(href);
            const nameEl = div.querySelector("[data-attrid='title'], .dbg0pd, .OSrYbf, div[role='heading'], [class*='title']");
            const name = nameEl ? textOf(nameEl) : "";
            cards.push({ el: a, container: div, href, name });
          }
        }
      }
    }

    return cards;
  }

  // ---------- detail panel ----------
  function isDetailPanelOpen() {
    const selectors = [
      'button[data-item-id="address"]',
      'a[data-item-id="authority"]',
      'button[data-item-id^="phone:tel:"]',
      'button[data-item-id="oloc"]',
      'button[data-item-id^="oh:"]',
      'h1.DUwif',
      'h1.fontHeadlineLarge'
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el && el.offsetParent !== null) {
        return true;
      }
    }
    if (/\/maps\/place\//.test(window.location.href)) {
      const h1 = document.querySelector("h1.DUwif, h1.fontHeadlineLarge, div[role='main'] h1");
      if (h1 && h1.offsetParent !== null && textOf(h1) && textOf(h1).toLowerCase() !== "google maps") {
        return true;
      }
    }
    return false;
  }

  async function waitForDetailPanel(timeout) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (isDetailPanelOpen()) return true;
      if (!state.running) return false;
      await sleep(200);
    }
    return false;
  }

  async function waitForFeedVisible(timeout = 12000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const feed = getFeed();
      if (feed && feed.offsetParent !== null) return true;
      if (getCards().length > 0) return true;
      await sleep(200);
    }
    return false;
  }

  // ---------- extractors ----------
  function parseName() {
    const h1 = $("h1.DUwif") || $('h1.fontHeadlineLarge') || $('div[role="main"] h1') || $('div[role="region"][aria-label*="Information"] h1') || $("h1");
    if (h1 && textOf(h1)) return textOf(h1);

    const addrBtn = $('button[data-item-id="address"]');
    if (addrBtn) {
      let node = addrBtn;
      for (let i = 0; i < 10 && node; i++) {
        node = node.parentElement;
        if (!node) break;
        const subH1 = $("h1", node);
        if (subH1 && textOf(subH1)) return textOf(subH1);
      }
    }
    return document.title.replace(/\s*-\s*Google Maps.*/i, "").trim() || "";
  }

  function parseRating() {
    const selectors = [
      'div.F7nice span[aria-hidden="true"]',
      '[role="img"][aria-label*="star"]',
      'span[aria-label*="star"]',
      '.MW4etd',
      '.fontDisplayLarge',
      '[jsaction*="rating"]'
    ];
    for (const sel of selectors) {
      const el = $(sel);
      if (el) {
        const label = el.getAttribute("aria-label") || el.textContent || "";
        const m = label.match(/(\d+\.?\d*)/);
        if (m) return m[1];
      }
    }
    return "";
  }

  function parseReviewCount() {
    const selectors = [
      'button[aria-label*="review" i]',
      'button[aria-label*="rating" i]',
      'span[aria-label*="review" i]',
      '.F7nice span:nth-child(2)',
      '.UY7Ffe'
    ];
    for (const sel of selectors) {
      const el = $(sel);
      if (!el) continue;
      const txt = el.getAttribute("aria-label") || el.textContent || "";
      // Prefer the count explicitly followed by "review(s)"
      const m = txt.match(/([\d][\d,]*)\s*reviews?/i);
      if (m) return m[1].replace(/,/g, "");
      // Otherwise take the last number (rating labels look like "4.5 stars").
      const nums = txt.replace(/,/g, "").match(/(\d+\.?\d*)/g);
      if (nums && nums.length) return nums[nums.length - 1];
    }
    return "";
  }

  function parseCategory() {
    const btn = $('button[jsaction*="category"]') || $('button[aria-label*="category" i]') || $('span.Dk_sz');
    if (btn) return textOf(btn);
    const main = $('div[role="main"]');
    if (main) {
      const span = $('button.Dk_sz, button[class*="Dk_sz"]', main);
      if (span) return textOf(span);
    }
    return "";
  }

  // Google wraps external links (website, social, booking) in redirect URLs
  // like https://www.google.com/url?q=https%3A%2F%2Fexample.com&sa=U...
  // or https://maps.google.com/?url=... . Decode these back to the real URL.
  function cleanRedirectUrl(href) {
    if (!href) return "";
    let h = String(href).trim();
    for (let i = 0; i < 3; i++) {
      try {
        const u = new URL(h);
        if (/(^|\.)google\.[a-z.]+$/i.test(u.hostname)) {
          const q = u.searchParams.get("q") || u.searchParams.get("url") || u.searchParams.get("dest") || "";
          if (q && /^https?:\/\//i.test(q)) { h = q; continue; }
        }
      } catch (e) {}
      break;
    }
    if (/^https?:\/\//i.test(h) || /^www\./i.test(h)) return h;
    return "";
  }

  // Splits a Google Maps address into structured parts. Google uses a simple
  // comma-separated format, e.g. "123 Main St, Austin, TX 78701, USA".
  // Works best when the last segment is the country and the one before it
  // holds the state/postal code; international addresses are handled loosely.
  const KNOWN_COUNTRIES = [
    "united states", "united states of america", "usa", "u.s.a", "u.s.a.", "america", "us",
    "canada", "united kingdom", "uk", "u.k", "u.k.", "great britain", "england", "scotland", "wales",
    "australia", "india", "germany", "france", "spain", "italy", "netherlands", "holland",
    "brazil", "mexico", "japan", "south korea", "korea", "singapore", "hong kong", "taiwan",
    "indonesia", "turkey", "switzerland", "sweden", "poland", "belgium", "austria", "south africa",
    "new zealand", "portugal", "ireland", "norway", "denmark", "finland", "argentina", "chile",
    "colombia", "peru", "philippines", "thailand", "vietnam", "malaysia", "china", "russia",
    "ukraine", "greece", "israel", "egypt", "nigeria", "kenya", "united arab emirates", "uae",
    "saudi arabia", "qatar", "kuwait", "czech republic", "czechia", "romania", "hungary", "croatia",
    "lithuania", "latvia", "estonia", "slovakia", "slovenia", "serbia", "bulgaria",
  ];

  // Two-letter state / province codes used to split "City, ST ZIP" style tails.
  const US_STATES = { al:1,ak:1,az:1,ar:1,ca:1,co:1,ct:1,de:1,fl:1,ga:1,hi:1,id:1,il:1,in:1,ia:1,ks:1,ky:1,la:1,me:1,md:1,ma:1,mi:1,mn:1,ms:1,mo:1,mt:1,ne:1,nv:1,nh:1,nj:1,nm:1,ny:1,nc:1,nd:1,oh:1,ok:1,or:1,pa:1,ri:1,sc:1,sd:1,tn:1,tx:1,ut:1,vt:1,va:1,wa:1,wv:1,wi:1,wy:1,dc:1,pr:1 };
  const AU_STATES = { nsw:1,vic:1,qld:1,wa:1,sa:1,tas:1,nt:1,act:1 };
  const CA_PROVINCES = { on:1,qc:1,bc:1,ab:1,mb:1,sk:1,ns:1,nb:1,nl:1,pe:1,yt:1,nt:1,nu:1 };
  const BR_STATES = { ac:1,al:1,ap:1,am:1,ba:1,ce:1,df:1,es:1,go:1,ma:1,mt:1,ms:1,mg:1,pa:1,pb:1,pr:1,pe:1,pi:1,rj:1,rn:1,rs:1,ro:1,rr:1,sc:1,sp:1,se:1,to:1 };
  const MX_STATES = { ag:1,bc:1,bcs:1,cam:1,coah:1,col:1,chis:1,chih:1,cdmx:1,dgo:1,gto:1,gro:1,hgo:1,jal:1,mex:1,mich:1,mor:1,nay:1,nl:1,oax:1,pue:1,qro:1,qroo:1,slp:1,sin:1,son:1,tab:1,tamps:1,tlax:1,ver:1,yuc:1,zac:1 };
  const AR_PROVINCES = { ba:1,cat:1,cba:1,crr:1,cha:1,chub:1,ctes:1,corr:1,er:1,fsa:1,juj:1,lp:1,mza:1,mnes:1,mis:1,neu:1,rn:1,sal:1,sju:1,sl:1,sc:1,tdf:1,tuc:1 };
  const IN_STATES = { "andhra pradesh":1,"arunachal pradesh":1,"assam":1,"bihar":1,"chhattisgarh":1,"goa":1,"gujarat":1,"haryana":1,"himachal pradesh":1,"jharkhand":1,"karnataka":1,"kerala":1,"madhya pradesh":1,"maharashtra":1,"manipur":1,"meghalaya":1,"mizoram":1,"nagaland":1,"odisha":1,"orissa":1,"punjab":1,"rajasthan":1,"sikkim":1,"tamil nadu":1,"telangana":1,"tripura":1,"uttar pradesh":1,"uttarakhand":1,"west bengal":1,"jammu and kashmir":1,"ladakh":1,"delhi":1,"puducherry":1,"chandigarh":1 };
  const matchStateOrProvince = (name) => {
    const n = String(name || "").trim().toLowerCase();
    if (US_STATES[n]) return n.toUpperCase();
    if (AU_STATES[n]) return n.toUpperCase();
    if (CA_PROVINCES[n]) return n.toUpperCase();
    if (BR_STATES[n]) return n.toUpperCase();
    if (MX_STATES[n]) return n.toUpperCase();
    if (AR_PROVINCES[n]) return n.toUpperCase();
    if (IN_STATES[n]) return String(name).trim();
    return "";
  };
  const isStateOrProvince = (code) => matchStateOrProvince(code) !== "";

  function parseAddressParts(address) {
    const res = { street: "", city: "", state: "", postalCode: "", country: "" };
    if (!address) return res;
    let parts = String(address).split(",").map((p) => p.trim()).filter(Boolean);
    if (!parts.length) return res;

    // Last segment is usually the country
    const last = parts[parts.length - 1];
    if (last && KNOWN_COUNTRIES.includes(last.toLowerCase())) {
      res.country = last;
      parts.pop();
    }

    // Next segment may be "State ZIP", "City Postcode" or just a postal code
    const tail = parts[parts.length - 1] || "";
    const postalMatch = tail.match(/(?:^|\s)(\d{5}(?:-\d{3,4})?|\d{3,6}|[A-Z]\d{4}[A-Z]{3}|[A-Z]\d[A-Z]\s?\d[A-Z]\d|[A-Z]{1,2}\d[A-Z0-9]?\s?\d[A-Z]{2})$/i);
    if (postalMatch) {
      res.postalCode = postalMatch[1];
      const statePart = tail.slice(0, postalMatch.index).trim();
      if (statePart && !/^\d+$/.test(statePart)) {
        // "Sydney NSW 2000" / "Toronto ON M5V 3L9" / "Karnataka 560001" -> city + state
        const codeMatch = statePart.match(/^(.+?)\s+([A-Za-z]{2,4})$/);
        const stateName = codeMatch ? codeMatch[2] : statePart;
        const resolvedState = matchStateOrProvince(stateName);
        if (codeMatch && resolvedState) {
          res.city = codeMatch[1].trim();
          res.state = resolvedState;
        } else if (resolvedState) {
          res.state = resolvedState;
        } else {
          // "London W1U 8ED" -> the word is actually the city
          res.city = statePart;
        }
      }
      parts.pop();
    }

    // Next segment is usually the city
    if (!res.city && parts.length) {
      res.city = parts.pop();
    }

    res.street = parts.join(", ");
    return res;
  }

  function parseWebsite() {
    const a = $('a[data-item-id="authority"]') ||
              $('a[aria-label*="website" i]') ||
              $('a[aria-label*="Site" i]') ||
              $('a[data-tooltip*="website" i]') ||
              $('a[data-item-id*="website" i]') ||
              $('a[href^="http"]:not([href*="google.com"]):not([href*="maps.google"]):not([href*="linkedin.com"]):not([href*="facebook.com"]):not([href*="instagram.com"]):not([href*="twitter.com"]):not([href*="youtube.com"]):not([href*="tiktok.com"])');
    if (a && a.href) return cleanRedirectUrl(a.href);
    return "";
  }

  // Extract website from a container (feed card or detail panel area)
  function extractWebsiteFromContainer(container) {
    if (!container) return "";
    // 1. Direct website links with website-related attributes
    const selectors = [
      'a[data-value="Website"]',
      'a[aria-label*="website" i]',
      'a[aria-label*="Site" i]',
      'a[data-tooltip*="website" i]',
      'a[data-item-id*="website" i]',
      'a[data-item-id="authority"]',
      // Generic external links (exclude Google/social)
      'a[href^="http"]:not([href*="google.com"]):not([href*="maps.google"]):not([href*="linkedin.com"]):not([href*="facebook.com"]):not([href*="instagram.com"]):not([href*="twitter.com"]):not([href*="x.com"]):not([href*="youtube.com"]):not([href*="tiktok.com"]):not([href*="tiktok"]):not([href*="wa.me"]):not([href*="mailto:"])'
    ];
    for (const sel of selectors) {
      const a = container.querySelector(sel);
      if (a && a.href) {
        const cleaned = cleanRedirectUrl(a.href);
        if (cleaned && /^https?:\/\//i.test(cleaned)) return cleaned;
      }
    }
    return "";
  }

  // ---------- phone extraction (E.164 / international with country code) ----------
  // Google Maps exposes the phone number in two ways:
  //   1. Detail panel button -> data-item-id="phone:tel:+1 512-555-1234"
  //      (international E.164 with country code - the most reliable source)
  //   2. Visible text / aria-label -> local format, e.g. "(512) 555-1234"
  // The displayed local format is NOT enough, so we always prefer the
  // data-item-id / tel: href, and when only a local number is available we
  // infer the country dialing code from the place's address / Google domain.
  const COUNTRY_CC_BY_TLD = {
    com: "1", ca: "1", br: "55", mx: "52", "co.in": "91", "co.jp": "81",
    "com.sg": "65", "com.hk": "852", "com.tw": "886", "com.au": "61",
    "co.uk": "44", "co.kr": "82", de: "49", fr: "33", es: "34", it: "39",
    nl: "31", "co.id": "62", "com.tr": "90", ch: "41", se: "46", pl: "48",
    be: "32", at: "43", "co.za": "27",
  };

  function googleCountryDialingCode() {
    try {
      const host = window.location.hostname.toLowerCase();
      const m = host.match(/google\.([a-z0-9.]+)$/);
      const tld = m ? m[1] : "com";
      // google.com is used globally and does NOT identify the country. Never
      // guess the US dialing code from it - it would corrupt e.g. Indian
      // numbers with a wrong +1. Only regional domains (google.co.in, ...)
      // give a trustworthy default.
      if (tld === "com") return "";
      return COUNTRY_CC_BY_TLD[tld] || "";
    } catch (e) {
      return "";
    }
  }

  function inferCountryCode(hintText) {
    const t = " " + String(hintText || "").toLowerCase().replace(/[.,]/g, " ") + " ";
    const names = [
      ["united states", "1"], ["united states of america", "1"], ["usa", "1"], [" us ", "1"],
      ["canada", "1"],
      ["united kingdom", "44"], ["u.k", "44"], [" uk ", "44"], ["england", "44"], ["great britain", "44"],
      ["australia", "61"], ["india", "91"], ["germany", "49"], ["france", "33"],
      ["spain", "34"], ["italy", "39"], ["netherlands", "31"], ["holland", "31"],
      ["brazil", "55"], ["mexico", "52"], ["japan", "81"], ["south korea", "82"],
      ["singapore", "65"], ["hong kong", "852"], ["taiwan", "886"], ["indonesia", "62"],
      ["turkey", "90"], ["switzerland", "41"], ["sweden", "46"], ["poland", "48"],
      ["belgium", "32"], ["austria", "43"], ["south africa", "27"],
    ];
    for (const [name, cc] of names) {
      if (t.includes(name)) return cc;
    }
    // US/CA/AU state or province abbreviations (e.g. "Austin, TX") and US
    // state names - covers feed-card addresses that omit the country.
    for (const abbr of Object.keys(US_STATES)) {
      if (t.includes(" " + abbr + " ")) return "1";
    }
    for (const abbr of Object.keys(CA_PROVINCES)) {
      if (t.includes(" " + abbr + " ")) return "1";
    }
    for (const abbr of Object.keys(AU_STATES)) {
      if (t.includes(" " + abbr + " ")) return "61";
    }
    const usStateNames = ["alabama","alaska","arizona","arkansas","california","colorado","connecticut","delaware","florida","georgia","hawaii","idaho","illinois","indiana","iowa","kansas","kentucky","louisiana","maine","maryland","massachusetts","michigan","minnesota","mississippi","missouri","montana","nebraska","nevada","new hampshire","new jersey","new mexico","new york","north carolina","north dakota","ohio","oklahoma","oregon","pennsylvania","rhode island","south carolina","south dakota","tennessee","texas","utah","vermont","virginia","washington","west virginia","wisconsin","wyoming"];
    for (const name of usStateNames) {
      if (t.includes(" " + name + " ")) return "1";
    }
    // India: states, union territories and major cities. An address like
    // "Bengaluru, Karnataka" clearly belongs to India, so map it to +91
    // instead of falling through to a generic guess.
    const inStatesAndUTs = ["andhra pradesh","arunachal pradesh","assam","bihar","chhattisgarh","goa","gujarat","haryana","himachal pradesh","jharkhand","karnataka","kerala","madhya pradesh","maharashtra","manipur","meghalaya","mizoram","nagaland","odisha","orissa","punjab","rajasthan","sikkim","tamil nadu","telangana","tripura","uttar pradesh","uttarakhand","west bengal","jammu and kashmir","ladakh","puducherry","chandigarh","delhi","andaman and nicobar","lakshadweep"];
    for (const name of inStatesAndUTs) {
      if (t.includes(" " + name + " ")) return "91";
    }
    const inCities = ["mumbai","bombay","new delhi","bengaluru","bangalore","chennai","madras","kolkata","calcutta","hyderabad","pune","ahmedabad","jaipur","surat","kochi","cochin","nagpur","indore","lucknow","kanpur","patna","bhopal","agra","varanasi","amritsar","visakhapatnam","vijayawada","coimbatore","madurai","mysuru","mysore","mangaluru","mangalore","bhubaneswar","guwahati","thiruvananthapuram","trivandrum","dehradun","raipur","ranchi","gurugram","gurgaon","noida","faridabad","ghaziabad","nashik","meerut","vadodara","rajkot","jodhpur","prayagraj","allahabad"];
    for (const name of inCities) {
      if (t.includes(" " + name + " ")) return "91";
    }
    return googleCountryDialingCode();
  }

  // Normalizes any phone string to international E.164 (+CC...). Accepts
  // "phone:tel:+1...", "tel:+44...", "(512) 555-1234", "+55 11 99999-9999", etc.
  function normalizePhoneWithCountry(raw, hintText) {
    if (!raw) return "";
    let s = String(raw).replace(/^(phone:)?(tel|callto):/i, "").trim();

    // Capture extension suffix (e.g. "ext. 42", "x 100")
    let ext = "";
    const extMatch = s.match(/(?:ext\.?|extension|x)\s*[:#]?\s*(\d{1,6})$/i);
    if (extMatch) {
      ext = extMatch[1];
      s = s.slice(0, extMatch.index).trim();
    }

    const digits = s.replace(/\D/g, "");
    if (!digits || digits.length < 7 || digits.length > 15) return "";

    // Already international: keep "+" and digits (E.164)
    if (/^\+/.test(s)) {
      return ext ? "+" + digits + " ext. " + ext : "+" + digits;
    }

    // Local format: prepend the inferred country dialing code
    const cc = inferCountryCode(hintText);
    if (cc) {
      // If the number already begins with the country code (written without
      // "+", e.g. "91 98765 43210" in India), keep it as-is.
      if (digits.startsWith(cc) && digits.length - cc.length >= 7 && digits.length - cc.length <= 12) {
        return ext ? "+" + digits + " ext. " + ext : "+" + digits;
      }
      let local = digits;
      if (local[0] === "0") local = local.slice(1); // drop national trunk prefix
      // Only prepend the code when the local number matches that country's
      // national numbering pattern - avoids corrupting numbers with "+1".
      if (plausibleNational(local, cc)) {
        const full = cc + local;
        if (full.length >= 8 && full.length <= 15) {
          return ext ? "+" + full + " ext. " + ext : "+" + full;
        }
      }
    }

    // No country code can be inferred - return digits as-is
    return ext ? digits + " ext. " + ext : digits;
  }

  // Checks a national (country-code-less) number against the pattern of the
  // inferred country so we never attach the wrong dialing code.
  function plausibleNational(local, cc) {
    // North American Numbering Plan: national numbers are exactly 10 digits
    // and the area code cannot start with 0 or 1.
    if (cc === "1") return /^[2-9]\d{2}\d{7}$/.test(local);
    // Most other countries: 6-12 national digits.
    return local.length >= 6 && local.length <= 12;
  }

  // Finds phone numbers inside a container (document or a feed card).
  // Google's authoritative source is the data-item-id attribute:
  //   <button data-item-id="phone:tel:+1 512-555-1234">
  // The value after "phone:tel:" is the international E.164 number (with
  // country code). tel:/callto: hrefs carry the same. Visible text is only
  // used as a last resort because it shows the local format.
  function findPhones(root, hintText) {
    const out = [];
    const seen = new Set();
    const push = (p) => {
      const clean = normalizePhoneWithCountry(p, hintText);
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    };

    // 1. Authoritative: elements carrying the E.164 number in data-item-id.
    for (const b of $all('[data-item-id^="phone:tel:"]', root)) {
      const itemId = (b.getAttribute("data-item-id") || "").replace(/^phone:tel:/i, "").trim();
      if (itemId) { push(itemId); continue; }
      const tel = b.querySelector('a[href^="tel:"], a[href^="callto:"]');
      if (tel) { push(tel.getAttribute("href")); continue; }
      push(b.getAttribute("aria-label") || textOf(b));
    }

    // 2. Authoritative: standalone tel: / callto: links.
    for (const a of $all('a[href^="tel:"], a[href^="callto:"]', root)) {
      push(a.getAttribute("href"));
    }

    // 3. Fallback: phone-labelled controls (visible local display format).
    for (const b of $all('[data-tooltip*="phone" i], button[aria-label*="phone" i], button[data-item-id="phone"]', root)) {
      push(b.getAttribute("aria-label") || textOf(b));
    }

    return out.slice(0, 3);
  }

  // Validates a raw phone candidate captured from visible text. Accepts any
  // run of digits/separators with 7-15 total digits, but rejects dates,
  // IP-like strings and short contiguous digit runs so we never store junk.
  function isPlausiblePhoneRun(v) {
    const s = String(v || "").trim();
    const d = s.replace(/\D/g, "");
    if (d.length < 7 || d.length > 15) return false;
    if (/^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(s)) return false; // dd/mm/yyyy date
    if (/^\d{1,3}(\.\d{1,3}){2,3}$/.test(s)) return false; // IPv4-like (dot-separated octets)
    const core = s.replace(/^\+?\(?/, "").replace(/[\s().\-/]+$/g, "");
    if (!/^\+/.test(s) && !/[^\d]/.test(core) && d.length < 10) return false; // short contiguous run
    return true;
  }

  function parsePhones() {
    // Use the place address / page text as a country hint for local-format numbers
    let hint = document.body ? document.body.innerText : "";
    const addrBtn = $('button[data-item-id="address"]') || $('button[aria-label*="Address" i]');
    if (addrBtn) hint = (addrBtn.getAttribute("aria-label") || textOf(addrBtn)).replace(/^Address:\s*/i, "") + " " + hint;
    return findPhones(document, hint);
  }

  function parseCid() {
    const href = window.location.href;
    const m = href.match(/ludocid=([0-9]+)/) || href.match(/cid=([0-9]+)/);
    if (m) return m[1];
    const hexCid = href.match(/1s0x[0-9a-f]+:0x([0-9a-f]+)/i);
    return hexCid ? String(parseInt(hexCid[1], 16)) : "";
  }

  function parsePriceLevel() {
    const el = $('span[aria-label*="Price" i]') || $('span[aria-label*="$"]');
    if (el) return textOf(el);
    return "";
  }

  function parseStatus() {
    const el = $('span[style*="color: rgb(217, 48, 37)"]') || $('span[style*="color: rgb(24, 128, 56)"]') || $('[aria-label*="Closed" i]') || $('[aria-label*="Open" i]');
    if (el) return textOf(el);
    return "";
  }

  function parseClaimed() {
    const text = document.body.innerText || "";
    if (/Claim this business/i.test(text) || /Own this business\?/i.test(text)) return false;
    return true;
  }

  function parseDescription() {
    const el = $('div[class*="PYvL1b"]') || $('div[class*="editorial"]') || $('div[aria-label*="Description" i]');
    if (el) return textOf(el);
    return "";
  }

  function parsePhotosCount() {
    const btn = $('button[aria-label*="photo" i]') || $('button[aria-label*="Photo" i]');
    if (btn) {
      const m = (btn.getAttribute("aria-label") || textOf(btn)).replace(/,/g, "").match(/(\d+)/);
      if (m) return parseInt(m[1], 10);
    }
    return 0;
  }

  function parseReviewTags() {
    const tags = [];
    for (const btn of $all('button[class*="Kb2vq"]')) {
      const t = textOf(btn);
      if (t) tags.push(t);
    }
    return tags.join("; ");
  }

  async function parseReviews(maxCount = 20) {
    const reviews = [];
    const btn = $('button[aria-label*="Reviews" i]') || $('button[data-tab-id="pws"]');
    if (btn) {
      try {
        btn.click();
        await sleep(600);
      } catch (e) {}
    }
    const nodes = $all('div[class*="jftiEf"]');
    for (const node of nodes.slice(0, maxCount)) {
      const author = textOf($('.d4r55', node));
      const text = textOf($('.wi7w9', node));
      const rating = parseRating();
      if (author || text) reviews.push({ author, text, rating });
    }
    try {
      const overviewBtn = $('button[aria-label*="Overview" i]') || $('button[data-tab-id="overview"]') || $('button[jsaction*="tab.overview"]');
      if (overviewBtn) overviewBtn.click();
    } catch (e) {}
    return reviews;
  }

  async function parseAttributes() {
    const attrs = [];
    for (const div of $all('div[class*="iP2Visual"], div[aria-label*="Attributes" i]')) {
      const t = textOf(div);
      if (t) attrs.push(t);
    }
    return attrs.join("; ");
  }

  function parseEmailFromListing() {
    const text = document.body.innerText || "";
    const m = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    return m ? m[0] : "";
  }

  // Extract email from a container (feed card or detail panel area)
  function extractEmailFromContainer(container) {
    if (!container) return "";
    // 1. mailto links
    const mailto = container.querySelector('a[href^="mailto:"]');
    if (mailto && mailto.href) {
      const email = mailto.href.replace(/^mailto:/i, "").split("?")[0].trim();
      if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(email)) return email;
    }
    // 2. Email pattern in visible text
    const text = textOf(container);
    const m = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    if (m) return m[0];
    return "";
  }

  const SOCIAL_HOSTS = {
    facebook: /(facebook\.com|fb\.com)/i,
    instagram: /instagram\.com/i,
    linkedin: /linkedin\.com/i,
    twitter: /(twitter\.com|x\.com)/i,
    youtube: /youtube\.com/i,
    tiktok: /tiktok\.com/i,
  };

  function parseSocialFromListing() {
    const out = { facebook: "", instagram: "", linkedin: "", twitter: "", youtube: "", tiktok: "" };
    for (const a of $all('a[href^="http"]')) {
      const href = cleanRedirectUrl(a.href);
      if (!href || /maps\.google/.test(href)) continue;
      for (const key in SOCIAL_HOSTS) {
        if (out[key]) continue;
        if (SOCIAL_HOSTS[key].test(href)) out[key] = href;
      }
    }
    return out;
  }

  function parseActionLinks() {
    const out = { bookingLink: "", menuLink: "", reservationLink: "", orderLinks: [] };
    for (const a of $all('a[href^="http"], a[data-item-id], button[data-item-id]')) {
      const href = cleanRedirectUrl(a.href || a.getAttribute("data-url") || "");
      const itemId = (a.getAttribute("data-item-id") || "").toLowerCase();
      const t = (textOf(a) + " " + (a.getAttribute("aria-label") || "")).toLowerCase();

      if (itemId.includes("action:book") || /book|appointment|schedule/i.test(t)) {
        if (href && !out.bookingLink) out.bookingLink = href;
      }
      if (itemId.includes("action:reserve") || /reserv/i.test(t)) {
        if (href && !out.reservationLink) out.reservationLink = href;
      }
      if (itemId.includes("action:menu") || /menu/i.test(t)) {
        if (href && !out.menuLink) out.menuLink = href;
      }
      if (itemId.includes("action:order") || /order/i.test(t)) {
        if (href && !out.orderLinks.includes(href)) out.orderLinks.push(href);
      }
    }
    return out;
  }

  async function parseHours() {
    const btn = $('button[data-item-id^="oh:"]') || $('button[aria-label*="hours" i]');
    if (!btn) return "";
    try {
      let root = $('div[role="main"]') || document;
      let rows = $all('tr[class*="BHr8fc"]', root);
      if (!rows.length) {
        btn.click();
        await sleep(rand(300, 600));
        rows = $all('tr[class*="BHr8fc"]', root);
        btn.click();
      }
      const hours = rows.map((r) => textOf(r)).filter(Boolean).join("; ");
      return hours;
    } catch (e) {
      return "";
    }
  }

  async function extractPlace(card) {
    const coords = parseCoordFromUrl(window.location.href) || { lat: "", lng: "" };
    const social = parseSocialFromListing();
    const actions = parseActionLinks();
    const phones = parsePhones();

    // Use the detail panel area as container for targeted extraction
    const detailContainer = $('div[role="main"]') || $('div[role="region"][aria-label*="Information"]') || document;

    let name = parseName();
    if ((!name || name.toLowerCase() === "google maps") && card && card.name) {
      name = card.name;
    }

    const place = {
      name: name,
      category: parseCategory(),
      rating: parseRating(),
      reviews: parseReviewCount(),
      address: "",
      street: "",
      city: "",
      state: "",
      postalCode: "",
      country: "",
      phone: phones[0] || "",
      phone2: phones[1] || "",
      phone3: phones[2] || "",
      website: extractWebsiteFromContainer(detailContainer),
      email: extractEmailFromContainer(detailContainer),
      email2: "",
      email3: "",
      facebook: social.facebook,
      instagram: social.instagram,
      linkedin: social.linkedin,
      twitter: social.twitter,
      youtube: social.youtube,
      tiktok: social.tiktok,
      hours: await parseHours(),
      priceLevel: parsePriceLevel(),
      plusCode: "",
      lat: coords.lat,
      lng: coords.lng,
      placeId: (window.location.href.match(/1s0x[0-9a-f]+:0x[0-9a-f]+/) || [""])[0],
      cid: parseCid(),
      mapsUrl: (card && card.href) ? card.href.split("?")[0] : window.location.href.split("?")[0],
      status: parseStatus(),
      claimed: parseClaimed(),
      description: parseDescription(),
      photosCount: parsePhotosCount(),
      attributes: "",
      bookingLink: actions.bookingLink,
      menuLink: actions.menuLink,
      reservationLink: actions.reservationLink,
      orderLinks: actions.orderLinks.join(" | "),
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
      query: state.query,
      scrapedAt: new Date().toISOString(),
      tags: [],
      followUp: "",
    };

    const addrBtn = $('button[data-item-id="address"]') || $('button[aria-label*="Address" i]') || $('button[data-tooltip*="Address" i]');
    if (addrBtn) {
      const rawAddr = addrBtn.getAttribute("aria-label") || textOf(addrBtn);
      place.address = rawAddr.replace(/^Address:\s*/i, "").trim();
    }

    const addrParts = parseAddressParts(place.address);
    place.street = addrParts.street;
    place.city = addrParts.city;
    place.state = addrParts.state;
    place.postalCode = addrParts.postalCode;
    place.country = addrParts.country;

    const plusBtn = $('button[data-item-id="oloc"]') || $('button[aria-label*="Plus code" i]');
    if (plusBtn) {
      const rawPlus = plusBtn.getAttribute("aria-label") || textOf(plusBtn);
      place.plusCode = rawPlus.replace(/^Plus code:\s*/i, "").trim();
    }

    if (state.config.collectReviews) {
      place.reviewTags = parseReviewTags();
      place.topReviews = await parseReviews(state.config.maxReviews || 20);
    } else {
      place.reviewTags = parseReviewTags();
    }

    place.attributes = await parseAttributes();

    if (typeof parseAgeFromText === "function") {
      const ageInfo = parseAgeFromText((place.attributes || "") + " " + (place.description || ""));
      place.businessAge = ageInfo.businessAge;
      place.estYear = ageInfo.estYear;
    }

    place.leadSource = "Google Maps";
    place.sourceUrl = window.location.href;
    place.sourceDomain = "google.com";
    place.sourcePageTitle = document.title;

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

      if (isMaps) {
        l.leadSource = "Google Maps";
        mapsLeads.push(l);
      } else if (src.includes("linkedin")) {
        l.leadSource = "LinkedIn";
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

    if (seenArr) payload[K_SEEN()] = seenArr;
    await chrome.storage.local.set(payload);
  }

  function purgeOldLogs(logArr) {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    return (logArr || []).filter((item) => {
      if (!item || !item.t) return false;
      const t = new Date(item.t).getTime();
      return !isNaN(t) && t >= cutoff;
    });
  }

  function logMsg(type, text) {
    try {
      chrome.storage.local.get("gm_log", (d) => {
        let arr = purgeOldLogs(d && d.gm_log);
        arr.push({ t: new Date().toISOString(), type, text: String(text).slice(0, 400) });
        if (arr.length > 500) arr = arr.slice(-500);
        chrome.storage.local.set({ gm_log: arr });
      });
    } catch (e) {}
  }

  async function getLeads() {
    const d = await chrome.storage.local.get(K_LEADS());
    return d[K_LEADS()] || [];
  }

  async function pushLead(place) {
    // Dedup key: the business cid is the most stable identifier (it survives
    // ad/organic/detail URL variations). Fall back to placeId, then URL.
    const key = (place.cid ? "cid:" + place.cid : "") || place.placeId || normUrl(place.mapsUrl || "");
    if (!key) return false;

    const d = await chrome.storage.local.get(K_SEEN());
    const seenArr = d[K_SEEN()] || [];
    if (seenArr.includes(key)) return false;
    seenArr.push(key);
    if (seenArr.length > 20000) seenArr.splice(0, seenArr.length - 20000);

    const leads = await getLeads();
    leads.push(place);
    state.collectedCount = leads.length;
    state.sessionCollected = (state.sessionCollected || 0) + 1;
    await saveLeadsWithSegmentation(leads, seenArr);
    saveStatus();

    // LIVE ANIMATED HUD OVERLAY UPDATE ON EVERY LEAD SAVED
    updateHud(place.name, state.sessionCollected, state.config.maxResults);
    return true;
  }

  function saveStatus() {
    const processedArr = Array.from(state.processed);
    const cappedProcessed = processedArr.length > 3000 ? processedArr.slice(-3000) : processedArr;
    chrome.storage.local.set({
      [K_STATUS]: {
        running: state.running,
        mode: state.mode,
        query: state.query,
        collected: state.collectedCount,
        sessionCollected: state.sessionCollected,
        processedCount: state.processed.size,
        gridQueue: state.grid ? state.grid.queue.length : 0,
        gridSearches: state.grid ? state.grid.searchesDone : 0,
        gridMaxSearches: state.grid ? state.grid.maxSearches : 0,
        gridDepth: state.grid ? state.grid.depth : 0,
        gridMaxDepth: state.grid ? state.grid.maxDepth : 0,
        feedCards: getCards().length,
        currentUrl: state.currentUrl || window.location.href,
        config: state.config,
        processed: cappedProcessed,
        grid: state.grid,
        currentCenter: state.currentCenter,
        directUrls: state.directUrls,
        collectedCount: state.collectedCount,
        pageStartCount: state.pageStartCount,
        navigations: state.navigations,
        gridResetCount: state.gridResetCount,
      },
    });
  }

  function saveRun() {
    const processedArr = Array.from(state.processed);
    const cappedProcessed = processedArr.length > 3000 ? processedArr.slice(-3000) : processedArr;
    chrome.storage.local.set({
      [K_RUN]: {
        active: state.running,
        mode: state.mode,
        query: state.query,
        config: state.config,
        processed: cappedProcessed,
        grid: state.grid,
        currentCenter: state.currentCenter,
        directUrls: state.directUrls,
        collectedCount: state.collectedCount,
        sessionCollected: state.sessionCollected,
        pageStartCount: state.pageStartCount,
        currentUrl: state.currentUrl || window.location.href,
        navigations: state.navigations,
        gridResetCount: state.gridResetCount,
      },
    });
  }

  function navigateTo(url) {
    state.currentUrl = url;
    state.navigations = (state.navigations || 0) + 1;
    saveRun();
    logMsg("info", "navigating to: " + url.slice(0, 100));
    try {
      window.location.href = url;
    } catch (e) {
      window.location.reload();
    }
  }

  function isGoogleLoading() {
    const spinner = document.querySelector('div.bJzME.tTVLSc, div.qq73Wh, .v75nqd, div[aria-label*="Loading" i], .sc-spinner');
    return spinner && spinner.offsetParent !== null;
  }

  function isEndOfListReached() {
    const endMarkers = document.querySelectorAll('.HlvSq, .PbZDSc, span.HlvSq, div.fontBodyMedium');
    for (const marker of endMarkers) {
      if (marker && marker.offsetParent !== null) {
        const txt = (marker.textContent || "").trim().toLowerCase();
        if (txt.includes("you've reached the end of the list") || txt.includes("no more results") || txt.includes("end of the list")) {
          const style = window.getComputedStyle(marker);
          if (style.display !== "none" && style.visibility !== "hidden" && marker.offsetHeight > 8) {
            return true;
          }
        }
      }
    }
    return false;
  }

  function getAllScrollableContainers() {
    const containers = new Set();

    // 1. Direct feed containers & parent wrappers in Google Maps
    const selectors = [
      'div[role="feed"]',
      'div.m6QErb.DxyBCb',
      'div.m6QErb[aria-label*="Results" i]',
      'div.m6QErb.WNBkOb',
      'div.m6QErb',
      'div[aria-label*="Results" i]',
      'div.TFQHme',
      'div[role="main"]'
    ];

    for (const sel of selectors) {
      for (const el of document.querySelectorAll(sel)) {
        if (el && (el.scrollHeight > el.clientHeight + 10 || el.getAttribute("role") === "feed")) {
          containers.add(el);
        }
        if (el && el.parentElement && el.parentElement.scrollHeight > el.parentElement.clientHeight + 10) {
          containers.add(el.parentElement);
        }
      }
    }

    // 2. Direct scrollable ancestors of place cards
    const sampleCards = document.querySelectorAll('div.Nv2pk, a.hfpxzc, div[role="article"]');
    for (const card of Array.from(sampleCards).slice(0, 6)) {
      let node = card.parentElement;
      while (node && node !== document.body && node !== document.documentElement) {
        if (node.scrollHeight > node.clientHeight + 10) {
          containers.add(node);
        }
        node = node.parentElement;
      }
    }

    if (containers.size === 0) {
      containers.add(document.documentElement);
      containers.add(document.body);
    }

    return Array.from(containers);
  }

  function findBestScrollable() {
    const scrollables = getAllScrollableContainers();
    let best = null;
    let bestSpace = -1;
    for (const el of scrollables) {
      try {
        const space = (el.scrollHeight || 0) - (el.clientHeight || 0) - (el.scrollTop || 0);
        if (space > bestSpace) {
          bestSpace = space;
          best = el;
        }
      } catch (e) {}
    }
    return best || document.scrollingElement || document.documentElement;
  }

  function nudgeScrollContainers() {
    const scrollables = getAllScrollableContainers();
    for (const el of scrollables) {
      try {
        el.scrollTop = Math.max(0, (el.scrollTop || 0) - 400);
      } catch (e) {}
    }
  }

  // Incremental, human-like scrolling. Jumping straight to the bottom of the
  // feed can skip Google's lazy-loading batches, so we scroll in small steps
  // that trigger the IntersectionObserver on every batch.
  async function scrollFeedToBottom() {
    const scrollables = getAllScrollableContainers();

    for (const el of scrollables) {
      try {
        if (typeof el.scrollBy === "function" && (el.scrollHeight > el.clientHeight + 10)) {
          const step = Math.max(220, Math.round((el.clientHeight || 600) * 0.5));
          let guard = 0;
          while (guard < 8) {
            const before = el.scrollTop;
            el.scrollBy({ top: step, behavior: "auto" });
            el.dispatchEvent(new WheelEvent("wheel", { deltaY: step, bubbles: true, cancelable: true }));
            el.dispatchEvent(new Event("scroll", { bubbles: true }));
            if (el.scrollTop === before) break;
            guard++;
            await sleep(rand(70, 140));
          }
        } else {
          el.scrollTop = el.scrollHeight;
          el.dispatchEvent(new Event("scroll", { bubbles: true }));
        }
      } catch (e) {}
    }

    // Final hard push to the bottom to catch anything the steps missed
    for (const el of scrollables) {
      try {
        el.scrollTop = el.scrollHeight;
        el.dispatchEvent(new Event("scroll", { bubbles: true }));
      } catch (e) {}
    }

    // Scroll last card into view to trigger IntersectionObserver
    const cards = getCards();
    if (cards.length > 0) {
      const last = cards[cards.length - 1];
      const target = last.container || last.el;
      if (target && typeof target.scrollIntoView === "function") {
        try {
          target.scrollIntoView({ block: "end", behavior: "smooth" });
        } catch (e) {}
      }
    }

    try { window.scrollBy(0, 400); } catch (e) {}
  }

  // Detects Google's anti-bot / CAPTCHA screens so we can back off instead of
  // either crashing or hammering the service further.
  function isBlockedOrCaptcha() {
    const text = ((document.body && document.body.innerText) || "").toLowerCase();
    if (/unusual traffic|captcha|recaptcha|verify you are human|unusual activity|enable javascript and cookies|why did this happen/i.test(text)) {
      return true;
    }
    if (document.querySelector('iframe[src*="recaptcha"], iframe[src*="google.com/recaptcha"], div.g-recaptcha, div[role="dialog"] iframe[src*="verify"]')) {
      return true;
    }
    return false;
  }

  // Pause with exponential backoff when Google appears to be throttling us.
  async function handleBlockOrCaptcha() {
    const backoff = [30000, 60000, 120000];
    for (let attempt = 0; attempt < backoff.length; attempt++) {
      logMsg("warn", "Possible Google block detected (CAPTCHA/traffic). Pausing " + Math.round(backoff[attempt] / 1000) + "s before retry " + (attempt + 1) + "...");
      updateHud("Google may be throttling. Pausing " + Math.round(backoff[attempt] / 1000) + "s (retry " + (attempt + 1) + ")...", state.sessionCollected, state.config.maxResults);
      await sleep(backoff[attempt]);
      if (!state.running || state.stopRequested) return false;
      if (!isBlockedOrCaptcha()) {
        logMsg("info", "Block appears cleared. Resuming scraping.");
        return true;
      }
      if (attempt >= 1) {
        logMsg("info", "Reloading page to clear the block screen...");
        navigateTo(window.location.href);
        return false;
      }
    }
    return false;
  }

  async function waitForMoreCards(timeout = 16000) {
    const start = Date.now();
    let scrollAttempts = 0;
    let endMarkerSightings = 0;
    let lastScrollTop = -1;
    let stuckCount = 0;

    logMsg("info", "Scrolling results feed to fetch more business listings...");
    while (Date.now() - start < timeout && state.running && !state.stopRequested) {
      await scrollFeedToBottom();
      scrollAttempts++;
      await sleep(Math.max(500, state.config.scrollPause || 600));

      if (isGoogleLoading()) {
        await sleep(900);
      }

      const currentCards = getCards();
      const unprocessed = currentCards.filter((c) => !state.processed.has(c.href));
      if (unprocessed.length > 0) {
        logMsg("info", `Fetched ${unprocessed.length} new business cards (Total in feed: ${currentCards.length})`);
        return true;
      }

      // Track scroll progress so we can detect a stuck/frozen scroll container
      const scroller = findBestScrollable();
      const topNow = scroller ? scroller.scrollTop : window.scrollY;
      if (topNow === lastScrollTop) stuckCount++;
      else stuckCount = 0;
      lastScrollTop = topNow;

      if (isEndOfListReached()) {
        endMarkerSightings++;
      } else {
        endMarkerSightings = 0;
      }

      // Only treat the feed as truly exhausted after several consecutive
      // sightings of the end marker AND a stuck scroll position.
      if (scrollAttempts >= 6 && endMarkerSightings >= 3 && stuckCount >= 3) {
        logMsg("info", "Reached the end of Google Maps results list.");
        return false;
      }

      // If we seem stuck, re-detect the scrollable container and re-target it
      if (stuckCount >= 2) {
        nudgeScrollContainers();
      }
    }

    return getCards().filter((c) => !state.processed.has(c.href)).length > 0;
  }

  async function waitForFirstCards(timeout = 25000) {
    const start = Date.now();
    logMsg("info", "waiting for initial results to load...");
    while (Date.now() - start < timeout && state.running && !state.stopRequested) {
      const n = getCards().length;
      if (n > 0) {
        logMsg("info", "found " + n + " initial cards after " + (Date.now() - start) + "ms");
        return true;
      }
      await scrollFeedToBottom();
      await sleep(600);
    }
    logMsg("warn", "no cards found after " + timeout + "ms wait");
    return getCards().length > 0;
  }

  function extractLeadFromFeedCard(card) {
    const container = card.container || (card.el && card.el.parentElement);
    const href = card.href || (card.el && card.el.href) || "";
    const coords = parseCoordFromUrl(href) || { lat: "", lng: "" };

    let name = card.name || "";
    if (!name && container) {
      const nameEl = container.querySelector(".qBF1Pd, .fontHeadlineSmall, [class*='title']");
      if (nameEl) name = textOf(nameEl);
    }
    if (!name && card.el) {
      name = card.el.getAttribute("aria-label") || textOf(card.el);
    }

    let rating = "";
    let reviews = "";
    if (container) {
      const ratingEl = container.querySelector(".MW4etd, span.ZkP5Je, span[aria-label*='star']");
      if (ratingEl) {
        const m = (ratingEl.getAttribute("aria-label") || textOf(ratingEl)).match(/(\d+\.?\d*)/);
        if (m) rating = m[1];
      }
      const reviewEl = container.querySelector(".UY7Ffe, span[aria-label*='review']");
      if (reviewEl) {
        const label = reviewEl.getAttribute("aria-label") || textOf(reviewEl);
        const m = label.match(/([\d][\d,]*)\s*reviews?/i) || label.replace(/,/g, "").match(/\(?(\d+)\)?/);
        if (m) reviews = m[1].replace(/,/g, "");
      }
    }

    let category = "";
    let address = "";
    let phone = "";
    let phone2 = "";
    let phone3 = "";
    let status = "";
    let priceLevel = "";
    let website = "";
    let bookingLink = "";
    let menuLink = "";

    if (container) {
      // Find website anchor
      website = extractWebsiteFromContainer(container);

      // Find booking / menu anchors
      const bookA = container.querySelector('a[data-value*="Book" i], a[aria-label*="Book" i], a[aria-label*="Reserve" i]');
      if (bookA) bookingLink = cleanRedirectUrl(bookA.href);

      const menuA = container.querySelector('a[data-value*="Menu" i], a[aria-label*="Menu" i], a[aria-label*="Order" i]');
      if (menuA) menuLink = cleanRedirectUrl(menuA.href);

      // Status (Open/Closed)
      const statusEl = container.querySelector('span[style*="color: rgb(217, 48, 37)"], span[style*="color: rgb(24, 128, 56)"]');
      if (statusEl) status = textOf(statusEl);

      // Price level
      const priceEl = container.querySelector('span[aria-label*="Price" i], span[aria-label*="$"]');
      if (priceEl) priceLevel = textOf(priceEl);

      // SERP (google.com/search) 3-pack cards expose fields through
      // data-attrid attributes instead of the Maps feed .W4Efsd rows.
      const serpTitle = container.querySelector('[data-attrid="title"], div.dbg0pd, div[role="heading"]');
      if (serpTitle && !name) name = textOf(serpTitle);

      const serpSub = container.querySelector('[data-attrid="subtitle"]');
      if (serpSub && !category) category = textOf(serpSub);

      const serpAddr = container.querySelector('[data-attrid="address"]');
      if (serpAddr && !address) address = textOf(serpAddr);

      const serpRating = container.querySelector('[data-attrid="rating_snippet"]');
      if (serpRating && !rating) {
        const txt = textOf(serpRating);
        const starM = txt.match(/(\d+(?:\.\d+)?)\s*★/);
        if (starM) rating = starM[1];
        else {
          const leadM = txt.match(/(\d+(?:\.\d+)?)/);
          if (leadM && parseFloat(leadM[1]) <= 5.5) rating = leadM[1];
        }
        const rcM = txt.match(/\(([\d,]+)\)/);
        if (rcM && !reviews) reviews = rcM[1].replace(/,/g, "");
      }

      // Parse W4Efsd text rows for category, address, phone
      const textRows = Array.from(container.querySelectorAll('.W4Efsd')).map(r => textOf(r)).filter(Boolean);

      // Authoritative source first: Google puts the international number in
      // data-item-id="phone:tel:+..." or tel: links inside the card.
      const cardPhones = findPhones(container, "");

      const serpPhone = container.querySelector('[data-attrid="phone_number"]');
      if (serpPhone) cardPhones.push(textOf(serpPhone));

      for (const row of textRows) {
        if (!cardPhones.length) {
          const phoneMatch = row.match(/(?<!\d)\+?\(?\d[\d\s().\-/]{6,21}/);
          if (phoneMatch && isPlausiblePhoneRun(phoneMatch[0])) {
            cardPhones.push(phoneMatch[0].trim());
          }
        }

        const parts = row.split(/[·•|]/).map(p => p.trim()).filter(Boolean);
        for (const p of parts) {
          if (/open|closed|hours/i.test(p)) {
            if (!status) status = p;
          } else if (/^\$+|\$\$\$+$/.test(p)) {
            if (!priceLevel) priceLevel = p;
          } else if (!category && p.length < 40 && !/\d{3}/.test(p) && !/star|review/i.test(p)) {
            category = p;
          } else if (!address && (/\d+\s+[A-Za-z]+|[A-Za-z]+,\s*[A-Z]{2}|\d{5}/.test(p) || p.length > 8)) {
            if (!/open|closed|mins|delivery/i.test(p)) {
              address = p;
            }
          }
        }
      }

      // Normalize card phones to international format using the card address /
      // category as the country hint (only adds a code when it is confident).
      const phoneHint = address + " " + category;
      if (cardPhones.length) {
        phone = normalizePhoneWithCountry(cardPhones[0], phoneHint);
        phone2 = normalizePhoneWithCountry(cardPhones[1] || "", phoneHint);
        phone3 = normalizePhoneWithCountry(cardPhones[2] || "", phoneHint);
      }
    }

    const addrParts = parseAddressParts(address);

    const placeIdMatch = href.match(/1s0x[0-9a-f]+:0x[0-9a-f]+/i);
    const placeId = placeIdMatch ? placeIdMatch[0] : "";
    let cid = "";
    const cidMatch = href.match(/ludocid=([0-9]+)/) || href.match(/cid=([0-9]+)/);
    if (cidMatch) cid = cidMatch[1];
    if (!cid) {
      const hexCid = href.match(/1s0x[0-9a-f]+:0x([0-9a-f]+)/i);
      if (hexCid) cid = String(parseInt(hexCid[1], 16));
    }

    const place = {
      name: name,
      category: category,
      rating: rating,
      reviews: reviews,
      address: address,
      street: addrParts.street,
      city: addrParts.city,
      state: addrParts.state,
      postalCode: addrParts.postalCode,
      country: addrParts.country,
      phone: phone,
      phone2: phone2,
      phone3: phone3,
      website: website,
      email: extractEmailFromContainer(container),
      email2: "",
      email3: "",
      email3: "",
      facebook: "",
      instagram: "",
      linkedin: "",
      twitter: "",
      youtube: "",
      tiktok: "",
      hours: status,
      priceLevel: priceLevel,
      plusCode: "",
      lat: coords.lat,
      lng: coords.lng,
      placeId: placeId,
      cid: cid,
      mapsUrl: href.split("?")[0],
      status: status,
      claimed: true,
      description: "",
      photosCount: 0,
      attributes: "",
      bookingLink: bookingLink,
      menuLink: menuLink,
      reservationLink: "",
      orderLinks: menuLink,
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
      query: state.query,
      scrapedAt: new Date().toISOString(),
      tags: [],
      followUp: "",
      leadSource: "Google Maps",
      sourceUrl: window.location.href,
      sourceDomain: "google.com",
      sourcePageTitle: document.title,
    };

    if (typeof scoreLead === "function") {
      scoreLead(place);
    }

    return place;
  }

  function getNextUnprocessedCard() {
    const cards = getCards();
    for (const card of cards) {
      if (!state.processed.has(card.href)) {
        return card;
      }
    }
    return null;
  }

  async function processCard(card) {
    const href = card.href || "";
    logMsg("info", "Processing lead: " + (card.name || href.slice(0, 60)));

    let place;
    if (state.config.deepDetails && !isSerpPage()) {
      // Optional Deep Inspection mode (click card -> extract 7-day hours/reviews -> close)
      let el = card.el;
      let container = card.container;
      if (!el || !el.isConnected) {
        const fresh = getCards();
        const match = fresh.find((c) => c.href === href);
        if (match) {
          el = match.el;
          container = match.container;
        }
      }

      if (el && el.isConnected) {
        try {
          if (typeof el.scrollIntoView === "function") {
            el.scrollIntoView({ block: "center", behavior: "instant" });
          }
          await sleep(300);
          el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
          el.click();

          const opened = await waitForDetailPanel(2500);
          if (opened) {
            await sleep(300);
            place = await extractPlace(card);
            await goBack();
          }
        } catch (e) {}
      }
    }

    // Fallback or default high-speed feed extraction
    if (!place || !place.name) {
      place = extractLeadFromFeedCard(card);
    }

    if (place && place.name) {
      updateHud(place.name, state.collectedCount + 1, state.config.maxResults);
      const pushed = await pushLead(place);
      if (pushed) logMsg("info", `Lead #${state.collectedCount} saved: ${place.name}`);
    }
  }

  /**
   * Close the detail panel and return to the search results feed.
   */
  async function goBack() {
    for (let attempt = 0; attempt < 4; attempt++) {
      if (!isDetailPanelOpen() && getCards().length > 0) {
        return true;
      }

      const closeButtons = document.querySelectorAll(
        'button[aria-label*="Back to results" i], ' +
        'button[jsaction*="pane.back"], ' +
        'button[jsaction*="searchbox.back"], ' +
        'button[aria-label="Back"], ' +
        'button[aria-label*="Back" i], ' +
        'button.hYBOP, ' +
        'button[data-tooltip*="Back" i], ' +
        'button[jsaction*="pane.close"], ' +
        'button[aria-label="Close"], ' +
        'button[aria-label*="Close" i]'
      );

      for (const btn of closeButtons) {
        if (btn && btn.offsetParent !== null) {
          try {
            btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
            btn.click();
          } catch (e) {}
        }
      }

      await sleep(250);

      try {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
      } catch (e) {}
      await sleep(150);

      if (!isDetailPanelOpen() && getCards().length > 0) {
        return true;
      }
    }

    return getCards().length > 0;
  }

  async function handlePageExhausted() {
    if (state.mode === "direct") {
      if (state.directUrls.length) {
        navigateTo(state.directUrls.shift());
        return true;
      }
      return false;
    }

    // Safety cap on total navigations to avoid runaway loops
    if ((state.navigations || 0) > 300) {
      logMsg("warn", "Reached max navigation safety cap (300). Stopping.");
      return false;
    }

    // Google SERP Next Page navigation
    if (isSerpPage()) {
      const nextBtn = $('a#pnnext') || $('a[aria-label*="Next" i]') || $('a[aria-label*="Next page" i]') || $('#pnnext') || $('a#pnnext span');
      const nextLink = nextBtn ? (nextBtn.href || (nextBtn.closest('a') && nextBtn.closest('a').href)) : null;
      if (nextLink) {
        logMsg("info", `Advancing to Next SERP Page (${state.sessionCollected}/${state.config.maxResults} leads collected)...`);
        updateHud(`Moving to next SERP page (${state.sessionCollected}/${state.config.maxResults})...`, state.sessionCollected, state.config.maxResults);
        await sleep(rand(600, 1200));
        navigateTo(nextLink);
        return true;
      }
      const u = new URL(window.location.href);
      const curStart = parseInt(u.searchParams.get("start") || "0", 10);
      const pageSize = Number(state.config.pageSize) || 20;
      const nextStart = curStart + pageSize;
      u.searchParams.set("start", nextStart);
      logMsg("info", `Advancing to SERP offset: start=${nextStart} (${state.sessionCollected}/${state.config.maxResults} leads)...`);
      updateHud(`Moving to next page offset ${nextStart}...`, state.sessionCollected, state.config.maxResults);
      await sleep(rand(600, 1200));
      navigateTo(u.toString());
      return true;
    }

    // Google Maps Area Expansion to reach target
    if (state.sessionCollected < state.config.maxResults) {
      if (!state.grid) {
        const center = state.currentCenter || extractCenterFromPage() || parseCoordFromUrl(window.location.href) || { lat: 30.2672, lng: -97.7431, zoom: 13 };
        state.grid = {
          zoom: center.zoom || 13,
          depth: 0,
          maxDepth: Math.max(1, state.config.gridMaxDepth || 1),
          maxSearches: state.config.gridMaxSearches || 30,
          queue: [],
          visited: [centerKey(center)],
          searchesDone: 0,
        };
      }

      // 1. Top up the queue with child centers around the current position
      if (!state.grid.queue.length) {
        const center = state.currentCenter || extractCenterFromPage() || parseCoordFromUrl(window.location.href);
        if (center) {
          const children = childGridCenters(center, state.grid.zoom || 13, (state.grid.depth || 0) + 1);
          for (const child of children) {
            const key = centerKey(child);
            if (state.grid.visited && state.grid.visited.includes(key)) continue;
            if (state.grid.queue.some((q) => centerKey(q) === key)) continue;
            state.grid.queue.push({
              lat: child.lat,
              lng: child.lng,
              depth: child.depth,
              url: buildSearchUrl(state.query, child, state.grid.zoom || 13),
            });
          }
        }
      }

      // 2. Pop next area from the queue
      if (state.grid.queue.length && state.grid.searchesDone < state.grid.maxSearches) {
        const next = state.grid.queue.shift();
        state.grid.searchesDone++;
        state.grid.depth = next.depth;
        if (state.grid.visited) state.grid.visited.push(centerKey(next));
        state.currentCenter = { lat: next.lat, lng: next.lng };

        logMsg("info", `Advancing to sub-grid area (${state.grid.searchesDone}/${state.grid.maxSearches}) to reach target ${state.config.maxResults} leads...`);
        updateHud(`Moving to surrounding area (${state.sessionCollected}/${state.config.maxResults} leads)...`, state.sessionCollected, state.config.maxResults);
        await sleep(rand(700, 1400));
        navigateTo(next.url);
        return true;
      }

      // 3. Budget exhausted but target not reached -> zoom out and start a fresh sweep
      const resetLimit = Number(state.config.gridResetLimit) || 12;
      if (state.sessionCollected < state.config.maxResults && (state.gridResetCount || 0) < resetLimit) {
        state.gridResetCount = (state.gridResetCount || 0) + 1;
        state.grid.searchesDone = 0;
        state.grid.depth = 0;
        const center = state.currentCenter || extractCenterFromPage() || parseCoordFromUrl(window.location.href);
        if (center) {
          state.grid.zoom = Math.max(9, (state.grid.zoom || 13) - 1);
          const children = childGridCenters(center, state.grid.zoom, 1);
          for (const child of children) {
            const key = centerKey(child);
            if (state.grid.visited && state.grid.visited.includes(key)) continue;
            state.grid.queue.push({
              lat: child.lat,
              lng: child.lng,
              depth: 1,
              url: buildSearchUrl(state.query, child, state.grid.zoom),
            });
          }
        }
        if (state.grid.queue.length) {
          const next = state.grid.queue.shift();
          state.grid.searchesDone++;
          if (state.grid.visited) state.grid.visited.push(centerKey(next));
          state.currentCenter = { lat: next.lat, lng: next.lng };
          logMsg("info", `Grid budget spent. Resetting grid (sweep ${state.gridResetCount}/${resetLimit}) at zoom ${state.grid.zoom} to continue toward target ${state.config.maxResults}...`);
          updateHud(`Starting new area sweep ${state.gridResetCount}/${resetLimit} (${state.sessionCollected}/${state.config.maxResults})...`, state.sessionCollected, state.config.maxResults);
          await sleep(rand(700, 1400));
          navigateTo(next.url);
          return true;
        }
      }
    }

    return false;
  }

  async function runLoop() {
    state.feedMaxSeen = 0;
    state.pageStartCount = state.sessionCollected;
    showHud();
    updateHud("Scanning page...", state.sessionCollected, state.config.maxResults);

    if (state.mode === "search") {
      const ready = await waitForFirstCards(25000);
      if (!ready) {
        logMsg("warn", "waitForFirstCards timed out, performing fallback feed scroll...");
        await scrollFeedToBottom();
        await sleep(2000);
      }
      if (!state.currentCenter) {
        state.currentCenter = extractCenterFromPage();
        if (state.currentCenter && state.grid) {
          state.grid.currentCenter = state.currentCenter;
        }
      }

      // Handle Start Page Card Offset on Google Maps
      const startPage = Number(state.config.startPage) || 1;
      const pageSize = Number(state.config.pageSize) || 20;
      const targetSkipCount = (startPage - 1) * pageSize;

      if (targetSkipCount > 0 && !isSerpPage() && state.processed.size < targetSkipCount) {
        logMsg("info", `Start Page offset active: skipping top ${targetSkipCount} cards to begin on Page ${startPage}...`);
        updateHud(`Skipping top ${targetSkipCount} cards (Page ${startPage})...`, state.sessionCollected, state.config.maxResults);

        let skipAttempts = 0;
        while (state.running && !state.stopRequested && state.processed.size < targetSkipCount && skipAttempts < 30) {
          const allLoaded = getCards();
          for (const card of allLoaded) {
            if (state.processed.size >= targetSkipCount) break;
            state.processed.add(card.href);
          }
          if (state.processed.size >= targetSkipCount) {
            logMsg("info", `Skipped ${state.processed.size} cards. Starting extraction from card #${state.processed.size + 1} (Page ${startPage})!`);
            break;
          }
          await scrollFeedToBottom();
          await sleep(state.config.scrollPause || 600);
          skipAttempts++;
        }
        state.feedMaxSeen = getCards().length;
        updateHud(`Starting extraction from Page ${startPage}...`, state.sessionCollected, state.config.maxResults);
      }
    }

    try {
      const done = await mainLoop();
      if (done) await finish();
    } catch (e) {
      logMsg("error", "run loop crashed: " + (e && e.message ? e.message : e));
      await finish();
    }
  }

  async function mainLoop() {
    let idleScrolls = 0;

    while (state.running && !state.stopRequested) {
      if (state.config.maxResults && state.sessionCollected >= state.config.maxResults) {
        logMsg("info", `Target max leads reached (${state.sessionCollected}/${state.config.maxResults}). Total in database: ${state.collectedCount}`);
        break;
      }

      // Safety check: verify we are on Google Maps or SERP
      if (!window.location.href.includes("google.com/maps") && !isSerpPage()) {
        logMsg("error", "Page navigated away from Google Maps. Stopping scraper.");
        break;
      }

      // Google CAPTCHA / unusual-traffic protection: pause with backoff instead of stopping
      if (isBlockedOrCaptcha()) {
        const recovered = await handleBlockOrCaptcha();
        if (!recovered) {
          logMsg("error", "Google block did not clear. Stopping scraper.");
          break;
        }
        idleScrolls = 0;
        continue;
      }

      if (state.mode === "direct") {
        const ok = await waitForDetailPanel(15000);
        if (ok) {
          await sleep(rand(400, 900));
          const place = await extractPlace();
          await pushLead(place);
        }
        state.directUrls.shift();
        if (state.directUrls.length) {
          await sleep(rand(700, 1200));
          navigateTo(state.directUrls[0]);
          return false;
        }
        break;
      }

      // 1. Process all available cards currently in view
      const currentCards = getCards();
      let newCardsProcessed = 0;

      for (const card of currentCards) {
        if (!state.running || state.stopRequested) break;
        if (state.config.maxResults && state.sessionCollected >= state.config.maxResults) break;

        if (!state.processed.has(card.href)) {
          state.processed.add(card.href);
          newCardsProcessed++;
          try {
            await processCard(card);
            saveRun();
          } catch (e) {
            logMsg("error", "Error processing card: " + (e && e.message ? e.message : e));
          }
          // Human-like pacing between cards (Google best practice to avoid throttling)
          await sleep(rand(250, 650));
        }
      }

      if (state.config.maxResults && state.sessionCollected >= state.config.maxResults) {
        logMsg("info", `Target max leads reached in this session (${state.sessionCollected}/${state.config.maxResults}).`);
        break;
      }

      // 2. If new cards were processed, reset idle counter and scroll down to load more
      if (newCardsProcessed > 0) {
        idleScrolls = 0;
        await scrollFeedToBottom();
        await sleep(Math.max(400, state.config.scrollPause || 600));
        continue;
      }

      // 3. If no new cards in current view, scroll and wait for lazy loading
      idleScrolls++;
      updateHud("Scrolling for more leads...", state.sessionCollected, state.config.maxResults);

      const hasMore = await waitForMoreCards(16000);
      if (!hasMore) {
        const maxStallRounds = Number(state.config.maxStallRounds) || 4;
        if (idleScrolls >= maxStallRounds) {
          const moved = await handlePageExhausted();
          if (moved) return false;
          logMsg("info", `All available listings exhausted for query '${state.query}'.`);
          break;
        }
        // Backoff before the next scroll round so Google is not hammered
        await sleep(rand(1200, 2500));
      }

      await sleep(250);
    }
    return true;
  }

  async function finish() {
    state.running = false;
    state.stopRequested = false;
    hideHud();
    const d = await chrome.storage.local.get(K_RUN());
    if (d[K_RUN()]) {
      d[K_RUN()].active = false;
      await chrome.storage.local.set({ [K_RUN()]: d[K_RUN()] });
    }
    saveStatus();
    try {
      await chrome.runtime.sendMessage({
        action: "scrapeDone",
        query: state.query,
        mode: state.mode,
        collected: state.collectedCount,
        sessionCollected: state.sessionCollected,
      });
    } catch (e) {}
  }

  async function start(config) {
    if (state.running) return { ok: false, reason: "already-running" };

    const leads = await getLeads();
    state.running = true;
    state.stopRequested = false;
    state.config = Object.assign({}, DEFAULT_CONFIG, config || {});
    state.mode = config.mode || "search";
    state.query = config.query || currentQueryFromUrl();
    state.processed = new Set();
    state.directUrls = Array.isArray(config.urls) ? config.urls.slice() : [];
    state.sessionCollected = 0;
    state.collectedCount = leads.length;
    state.pageStartCount = 0;
    state.currentUrl = window.location.href;
    state.grid = null;
    state.currentCenter = null;
    state.navigations = 0;
    state.gridResetCount = 0;

    if (state.mode === "search") {
      const center = parseCoordFromUrl(window.location.href);
      const zoom = center ? center.zoom : 13;
      const skipSearches = Math.max(0, (state.config.startPage || 1) - 1) * (state.config.pageSize || 20);
      state.grid = {
        zoom,
        depth: 0,
        maxDepth: Math.max(0, state.config.gridMaxDepth),
        maxSearches: state.config.gridMaxSearches,
        queue: [],
        visited: [center ? centerKey(center) : ""],
        searchesDone: 0,
        skipSearches: skipSearches,
      };
      state.currentCenter = center ? { lat: center.lat, lng: center.lng } : null;

      // Handle Google SERP page navigation if on google.com/search
      if (isSerpPage()) {
        const startPage = Number(state.config.startPage) || 1;
        const pageSize = Number(state.config.pageSize) || 20;
        const targetOffset = (startPage - 1) * pageSize;
        const u = new URL(window.location.href);
        const curStart = parseInt(u.searchParams.get("start") || "0", 10);
        if (curStart !== targetOffset) {
          u.searchParams.set("start", targetOffset);
          saveRun();
          saveStatus();
          showHud();
          updateHud(`Navigating to SERP Page ${startPage} (offset ${targetOffset})...`, state.sessionCollected, state.config.maxResults);
          navigateTo(u.toString());
          return { ok: true };
        }
      } else if (state.query) {
        // Auto-navigate to search results page if currently on generic Maps page or different query
        const currentQ = currentQueryFromUrl();
        const hasSearchUrl = window.location.href.includes("/maps/search/");
        if (!hasSearchUrl || (currentQ && currentQ.toLowerCase() !== state.query.toLowerCase())) {
          saveRun();
          saveStatus();
          showHud();
          updateHud("Navigating to search results...", state.sessionCollected, state.config.maxResults);
          const searchUrl = buildSearchUrl(state.query, center, zoom);
          navigateTo(searchUrl);
          return { ok: true };
        }
      }
    }

    saveRun();
    saveStatus();
    showHud();
    updateHud("Scraping started...", state.sessionCollected, state.config.maxResults);
    runLoop();
    return { ok: true };
  }

  function stop() {
    state.stopRequested = true;
    hideHud();
    // Force save all leads and state before stopping
    saveLeadsWithSegmentation(state.leads || [], state.seenArr || []);
    chrome.storage.local.get(K_RUN(), (d) => {
      if (d[K_RUN()]) {
        d[K_RUN()].active = false;
        chrome.storage.local.set({ [K_RUN()]: d[K_RUN()] });
      }
    });
    saveStatus();
    saveRun();
    return { ok: true };
  }

  function status() {
    return {
      running: state.running,
      collected: state.collectedCount,
      sessionCollected: state.sessionCollected,
      processedCount: state.processed.size,
      mode: state.mode,
      query: state.query,
      gridQueue: state.grid ? state.grid.queue.length : 0,
      gridSearches: state.grid ? state.grid.searchesDone : 0,
      gridMaxSearches: state.grid ? state.grid.maxSearches : 0,
      gridDepth: state.grid ? state.grid.depth : 0,
      gridMaxDepth: state.grid ? state.grid.maxDepth : 0,
      feedCards: getCards().length,
      currentUrl: window.location.href,
    };
  }

  async function tryResume() {
    const d = await chrome.storage.local.get(K_RUN());
    const run = d[K_RUN()];
    if (!run || !run.active) return false;
    if (!window.location.href.includes("/maps/") && !isSerpPage()) return false;

    state.running = true;
    state.stopRequested = false;
    state.config = Object.assign({}, DEFAULT_CONFIG, run.config || {});
    state.mode = run.mode || "search";
    state.query = run.query || "";
    state.processed = new Set(run.processed || []);
    state.grid = run.grid || null;
    state.currentCenter = run.currentCenter || null;
    state.directUrls = run.directUrls || [];
    state.sessionCollected = run.sessionCollected || 0;
    state.collectedCount = run.collectedCount || 0;
    state.pageStartCount = run.pageStartCount || state.sessionCollected;
    state.currentUrl = run.currentUrl || window.location.href;
    state.navigations = run.navigations || 0;
    state.gridResetCount = run.gridResetCount || 0;
    if (state.mode === "search" && !state.currentCenter) {
      state.currentCenter = extractCenterFromPage();
    }
    saveStatus();
    showHud();
    updateHud("Resuming extraction...", state.sessionCollected, state.config.maxResults);
    runLoop();
    return true;
  }

  setInterval(() => {
    if (state.running && !state.stopRequested) {
      chrome.runtime.sendMessage({ action: "keepAlive" }).catch(() => {});
    }
  }, 15000);

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    switch (msg && msg.action) {
      case "ping":
        sendResponse({ pong: true, ok: true, mode: "maps" });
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
        sendResponse(status());
        return false;
      default:
        sendResponse({ ok: false });
        return false;
    }
  });

  saveStatus();
  tryResume();
})();