"use strict";

const K_LEADS = "gm_leads";
const K_SETTINGS = "gm_settings";
const FOLLOW_OPTIONS = ["New", "Contacted", "Qualified", "Follow-up", "Done"];

// ============================================================
// VERIFICATION MODULE
// ============================================================
const VERIFICATION_CHECKS = {
  phone: {
    label: "Phone",
    weight: 25,
    async check(lead) {
      const issues = [];
      const phone = lead.phone || lead.phone2 || lead.phone3;
      if (!phone) return { passed: false, score: 0, issues: ["No phone number"] };
      
      const digits = phone.replace(/\D/g, "");
      if (!/^\+\d{8,15}$/.test(phone)) {
        issues.push("Not in E.164 format (+CC...)");
      }
      if (digits.length < 8 || digits.length > 15) {
        issues.push("Invalid digit count");
      }
      // Check for trunk prefix not stripped
      if (/^\+0\d/.test(phone)) {
        issues.push("Leading trunk zero not stripped");
      }
      // Check plausible national number
      const ccMatch = phone.match(/^\+(\d{1,3})/);
      if (ccMatch) {
        const cc = ccMatch[1];
        const national = digits.slice(cc.length);
        if (cc === "1" && !/^[2-9]\d{9}$/.test(national)) {
          issues.push("Not a valid NANP number");
        } else if (cc !== "1" && (national.length < 6 || national.length > 12)) {
          issues.push("National number length implausible");
        }
      }
      return { passed: issues.length === 0, score: issues.length === 0 ? 100 : Math.max(0, 100 - issues.length * 25), issues };
    }
  },
  email: {
    label: "Email",
    weight: 20,
    async check(lead) {
      const issues = [];
      const email = lead.email || lead.email2 || lead.email3;
      if (!email) return { passed: false, score: 0, issues: ["No email address"] };
      
      const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
      if (!emailRegex.test(email)) {
        issues.push("Invalid email format");
      }
      // Check for generic/free domains
      const domain = email.split("@")[1]?.toLowerCase();
      const genericDomains = ["gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "aol.com", "icloud.com", "protonmail.com", "yandex.ru", "mail.ru"];
      if (genericDomains.includes(domain)) {
        issues.push("Generic/free email domain (not business)");
      }
      // Check for suspicious patterns
      if (/^(info|contact|support|admin|sales|hello|office)@/.test(email)) {
        issues.push("Generic role-based email");
      }
      return { passed: issues.length === 0, score: issues.length === 0 ? 100 : Math.max(0, 100 - issues.length * 30), issues };
    }
  },
  website: {
    label: "Website",
    weight: 20,
    async check(lead) {
      const issues = [];
      const url = lead.website;
      if (!url) return { passed: false, score: 0, issues: ["No website URL"] };
      
      try {
        const u = new URL(url.startsWith("http") ? url : "https://" + url);
        if (u.protocol !== "https:") issues.push("Not HTTPS");
        // Check for Google redirect
        if (/(^|\.)google\.[a-z.]+$/.test(u.hostname)) issues.push("Google redirect URL not cleaned");
        // Check for parked/placeholder domains
        if (/^www\.\d+\./.test(u.hostname)) issues.push("Suspicious numeric subdomain");
      } catch (e) {
        issues.push("Invalid URL format");
      }
      return { passed: issues.length === 0, score: issues.length === 0 ? 100 : Math.max(0, 100 - issues.length * 40), issues };
    }
  },
  address: {
    label: "Address",
    weight: 15,
    async check(lead) {
      const issues = [];
      if (!lead.address) return { passed: false, score: 0, issues: ["No address"] };
      if (!lead.city) issues.push("Missing city");
      if (!lead.state) issues.push("Missing state/province");
      if (!lead.postalCode) issues.push("Missing postal code");
      if (!lead.country) issues.push("Missing country");
      if (lead.address.length < 10) issues.push("Address too short");
      return { passed: issues.length === 0, score: issues.length === 0 ? 100 : Math.max(0, 100 - issues.length * 20), issues };
    }
  },
  social: {
    label: "Social Media",
    weight: 10,
    async check(lead) {
      const issues = [];
      const platforms = ["facebook", "instagram", "linkedin", "twitter", "youtube", "tiktok"];
      const found = platforms.filter(p => lead[p]);
      if (found.length === 0) issues.push("No social media links");
      else if (found.length < 2) issues.push("Only " + found.length + " social platform(s)");
      return { passed: found.length >= 2, score: Math.min(100, found.length * 30), issues };
    }
  },
  completeness: {
    label: "Data Completeness",
    weight: 10,
    async check(lead) {
      const required = ["name", "category", "phone", "email", "website", "address", "city", "state", "country", "rating", "reviews"];
      const present = required.filter(f => lead[f] && String(lead[f]).trim()).length;
      const pct = Math.round((present / required.length) * 100);
      const issues = pct < 80 ? [`Only ${pct}% of fields populated`] : [];
      return { passed: pct >= 80, score: pct, issues };
    }
  }
};

async function verifyLead(lead) {
  const results = {};
  let totalWeight = 0, weightedScore = 0;
  for (const [key, check] of Object.entries(VERIFICATION_CHECKS)) {
    const result = await check.check(lead);
    results[key] = { ...result, label: check.label, weight: check.weight };
    totalWeight += check.weight;
    weightedScore += result.score * check.weight;
  }
  const overallScore = totalWeight ? Math.round(weightedScore / totalWeight) : 0;
  const passedCount = Object.values(results).filter(r => r.passed).length;
  const totalChecks = Object.keys(results).length;
  return { overallScore, passedCount, totalChecks, results };
}

function getVerificationBadge(score) {
  if (score >= 90) return { label: "Verified ✅", class: "badge-verified", color: "#10b981" };
  if (score >= 70) return { label: "Partial ⚠️", class: "badge-partial", color: "#f59e0b" };
  return { label: "Unverified ❌", class: "badge-unverified", color: "#ef4444" };
}

// Add to lead object
async function enrichWithVerification(lead) {
  const verification = await verifyLead(lead);
  return { ...lead, verification };
}

const COLUMNS = [
  ["Select", "select"],
  ["Business Name", "name"],
  ["Score & Grade", "leadScore"],
  ["Verification", "verification"],
  ["Source", "leadSource"],
  ["Category", "category"],
  ["City", "city"],
  ["Rating & Reviews", "rating"],
  ["Age", "businessAge"],
  ["Phone", "phone"],
  ["WhatsApp", "whatsapp"],
  ["Email", "email"],
  ["Website", "website"],
  ["GMB Claim", "gmbClaim"],
  ["Address", "address"],
  ["Opportunities", "opportunityFlags"],
  ["CRM Status", "followUp"],
  ["Tags", "tags"],
  ["Actions", "actions"],
];

let leads = [];
let selectedLeadIds = new Set();
let activeFilterPill = "all";
let sortKey = "score_desc";
let sortAsc = false;
let activeDrawerLead = null;

const $ = (id) => document.getElementById(id);

const els = {
  // KPIs
  kpiTotal: $("kpiTotal"),
  kpiBreakdown: $("kpiBreakdown"),
  kpiAvgScore: $("kpiAvgScore"),
  kpiGradeBreakdown: $("kpiGradeBreakdown"),
  kpiOpportunities: $("kpiOpportunities"),
  kpiOppBreakdown: $("kpiOppBreakdown"),
  kpiContactRate: $("kpiContactRate"),
  kpiContactBreakdown: $("kpiContactBreakdown"),

  // Search & Filters
  search: $("filterSearch"),
  searchCount: $("searchCount"),
  filterPills: $("filterPills"),
  source: $("filterSource"),
  domain: $("filterDomain"),
  opportunity: $("filterOpportunity"),
  agePreset: $("filterAgePreset"),
  followUp: $("filterFollowUp"),
  sortOrder: $("sortOrder"),
  leadScore: $("filterLeadScore"),
  rating: $("filterRating"),
  reviews: $("filterReviews"),
  phone: $("filterPhone"),
  email: $("filterEmail"),
  pixel: $("filterPixel"),
  booking: $("filterBooking"),
  operational: $("filterOperational"),

  // Table
  counts: $("counts"),
  pageSizeSelect: $("pageSizeSelect"),
  thead: $("thead"),
  tbody: $("tbody"),

  // Bulk Toolbar
  bulkToolbar: $("bulkToolbar"),
  selectedCountText: $("selectedCountText"),
  btnExportSelectedXlsx: $("btnExportSelectedXlsx"),
  btnExportSelectedCsv: $("btnExportSelectedCsv"),
  btnDeleteSelected: $("btnDeleteSelected"),
  btnDeselectAll: $("btnDeselectAll"),

  // Top Buttons
  btnExportXlsx: $("btnExportXlsx"),
  btnExportCsv: $("btnExportCsv"),
  btnExportJson: $("btnExportJson"),
  btnGSheets: $("btnGSheets"),
  btnVisualMap: $("btnVisualMap"),
  btnRefresh: $("btnRefresh"),
  btnClearAll: $("btnClearAll"),

  // Drawer
  drawerOverlay: $("drawerOverlay"),
  drawerContent: $("drawerContent"),
  btnCloseDrawer: $("btnCloseDrawer"),
  drawerTitle: $("drawerTitle"),
  drawerSubtitle: $("drawerSubtitle"),
  drawerScoreBadge: $("drawerScoreBadge"),
  drawerAgeBadge: $("drawerAgeBadge"),
  drawerOppList: $("drawerOppList"),
  drawerRating: $("drawerRating"),
  drawerReviews: $("drawerReviews"),
  drawerClaimed: $("drawerClaimed"),
  drawerPhone: $("drawerPhone"),
  drawerPhone2: $("drawerPhone2"),
  drawerEmail: $("drawerEmail"),
  drawerEmail2: $("drawerEmail2"),
  drawerWebsite: $("drawerWebsite"),
  drawerGmbClaim: $("drawerGmbClaim"),
  drawerAddress: $("drawerAddress"),
  drawerPlaceId: $("drawerPlaceId"),
  drawerCms: $("drawerCms"),
  drawerPixels: $("drawerPixels"),
  drawerAnalytics: $("drawerAnalytics"),
  drawerBooking: $("drawerBooking"),
  drawerAIPitch: $("drawerAIPitch"),
  btnGenAIPitch: $("btnGenAIPitch"),
};

function fmt(v) {
  if (Array.isArray(v)) return v.join("; ");
  return v == null ? "" : String(v);
}

function getLeadId(l) {
  return l.placeId || l.cid || l.mapsUrl || l.website || (l.name + "_" + l.phone);
}

function mergeLeads(leadArray) {
  if (!leadArray.length) return null;
  if (leadArray.length === 1) return leadArray[0];

  // Group by CID first, then PlaceID, then name+city
  const groups = new Map();
  for (const l of leadArray) {
    const key = l.cid ? `cid:${l.cid}` : (l.placeId ? `pid:${l.placeId}` : `name:${(l.name || "").toLowerCase()}_${(l.city || "").toLowerCase()}`);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(l);
  }

  // Merge each group
  const mergedLeads = [];
  for (const group of groups.values()) {
    if (group.length === 1) {
      mergedLeads.push(group[0]);
      continue;
    }
    // Pick best field from each lead
    const merged = { ...group[0] };
    for (const l of group.slice(1)) {
      for (const key of Object.keys(l)) {
        if (!merged[key] && l[key]) {
          merged[key] = l[key];
        } else if (Array.isArray(merged[key]) && Array.isArray(l[key])) {
          merged[key] = [...new Set([...merged[key], ...l[key]])];
        } else if (typeof merged[key] === "string" && typeof l[key] === "string" && l[key].length > merged[key].length) {
          // Prefer longer strings for text fields
          if (["description", "websiteTitle", "websiteDescription", "address", "hours"].includes(key)) {
            merged[key] = l[key];
          }
        } else if (typeof merged[key] === "number" && typeof l[key] === "number" && l[key] > merged[key]) {
          // Prefer higher numbers for scores, ratings, reviews, age
          if (["leadScore", "mapsScore", "rating", "reviews", "businessAge", "photosCount"].includes(key)) {
            merged[key] = l[key];
          }
        }
      }
    }
    mergedLeads.push(merged);
  }

  return mergedLeads.length === 1 ? mergedLeads[0] : mergedLeads[0];
}

// -------------------------------------------------------------
// SEGMENTATION & PERSISTENCE
// -------------------------------------------------------------
async function saveLeadsWithSegmentation(allLeads) {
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

  await chrome.storage.local.set({
    gm_leads: allLeads,
    gm_leads_maps: mapsLeads,
    gm_leads_linkedin: linkedinLeads,
    gm_leads_universal: universalLeads,
    gm_leads_by_domain: leadsByDomain,
    gm_leads_by_source: leadsBySource,
  });
}

function updateDomainDropdown() {
  if (!els.domain) return;
  const currentVal = els.domain.value;
  const domains = new Set();

  for (const l of leads) {
    const d = l.sourceDomain || (l.website ? (new URL(l.website.startsWith("http") ? l.website : "http://" + l.website).hostname || "other") : "other");
    if (d) domains.add(d);
  }

  els.domain.innerHTML = '<option value="all">All Page Domains</option>';
  Array.from(domains).sort().forEach((d) => {
    const opt = document.createElement("option");
    opt.value = d;
    opt.textContent = "🌐 " + d;
    els.domain.appendChild(opt);
  });

  if (currentVal && Array.from(domains).includes(currentVal)) {
    els.domain.value = currentVal;
  }
}

async function loadLeads() {
  const d = await chrome.storage.local.get(K_LEADS);
  leads = d[K_LEADS] || [];

  if (typeof scoreLead === "function") {
    let updated = false;
    for (const l of leads) {
      if (l.leadScore == null || l.leadScore === undefined || !l.mapsScore) {
        scoreLead(l);
        updated = true;
      }
    }
    if (updated) {
      await saveLeadsWithSegmentation(leads);
    }
  }

  updateDomainDropdown();
  updateKpiDeck();
  render();
}

// -------------------------------------------------------------
// KPI METRICS CALCULATION
// -------------------------------------------------------------
function updateKpiDeck() {
  const total = leads.length;
  els.kpiTotal.textContent = total.toLocaleString();

  let mapsCount = 0, liCount = 0, webCount = 0;
  let totalScore = 0;
  let topGradeCount = 0;
  let oppCount = 0, missingWebCount = 0, unclaimedCount = 0;
  let phoneCount = 0, emailCount = 0, contactableCount = 0;

  for (const l of leads) {
    const src = String(l.leadSource || "").toLowerCase();
    if (src.includes("maps")) mapsCount++;
    else if (src.includes("linkedin")) liCount++;
    else webCount++;

    const score = Number(l.leadScore) || 0;
    totalScore += score;
    const grade = l.leadGrade || "D";
    if (grade === "A+" || grade === "A") topGradeCount++;

    const opps = Array.isArray(l.opportunityFlags) ? l.opportunityFlags : [];
    if (opps.length > 0 || !l.website || !l.claimed) {
      oppCount++;
      if (!l.website) missingWebCount++;
      if (!l.claimed || /unclaimed/i.test(String(l.claimed))) unclaimedCount++;
    }

    const hasPhone = Boolean(l.phone || l.phone2);
    const hasEmail = Boolean(l.email || l.email2);
    if (hasPhone) phoneCount++;
    if (hasEmail) emailCount++;
    if (hasPhone || hasEmail) contactableCount++;
  }

  const avgScore = total > 0 ? Math.round(totalScore / total) : 0;
  const contactRate = total > 0 ? Math.round((contactableCount / total) * 100) : 0;

  els.kpiBreakdown.textContent = `Maps: ${mapsCount} • LinkedIn: ${liCount} • Web: ${webCount}`;
  els.kpiAvgScore.textContent = `${avgScore} / 100`;
  els.kpiGradeBreakdown.textContent = `Top Grade Leads (A+/A): ${topGradeCount} (${total > 0 ? Math.round((topGradeCount / total) * 100) : 0}%)`;
  els.kpiOpportunities.textContent = oppCount.toLocaleString();
  els.kpiOppBreakdown.textContent = `Missing Websites: ${missingWebCount} • Unclaimed: ${unclaimedCount}`;
  els.kpiContactRate.textContent = `${contactRate}%`;
  els.kpiContactBreakdown.textContent = `Phones: ${phoneCount} • Emails: ${emailCount}`;
}

// -------------------------------------------------------------
// FILTERING & SEARCH LOGIC
// -------------------------------------------------------------
function filtered() {
  const q = els.search ? els.search.value.toLowerCase().trim() : "";
  const srcScope = els.source ? els.source.value : "all";
  const domainFilter = els.domain ? els.domain.value : "all";
  const minScore = els.leadScore ? (parseInt(els.leadScore.value, 10) || 0) : 0;
  const minR = els.rating ? (parseFloat(els.rating.value) || 0) : 0;
  const minRv = els.reviews ? (parseInt(els.reviews.value, 10) || 0) : 0;
  const opp = els.opportunity ? els.opportunity.value : "all";
  const agePreset = els.agePreset ? els.agePreset.value : "all";
  const followUpVal = els.followUp ? els.followUp.value : "all";

  return leads.filter((l) => {
    // Quick Pill Filter
    if (activeFilterPill === "maps" && !String(l.leadSource || "").includes("Maps")) return false;
    if (activeFilterPill === "linkedin" && !String(l.leadSource || "").includes("LinkedIn")) return false;
    if (activeFilterPill === "universal" && !String(l.leadSource || "").includes("Web")) return false;
    if (activeFilterPill === "top_grade" && l.leadGrade !== "A+" && l.leadGrade !== "A") return false;
    if (activeFilterPill === "nowebsite" && l.website) return false;
    if (activeFilterPill === "unclaimed" && l.claimed && !/unclaimed/i.test(String(l.claimed))) return false;
    if (activeFilterPill === "has_phone" && !l.phone) return false;
    if (activeFilterPill === "has_email" && !l.email && !l.email2) return false;

    // Source Scope Dropdown
    if (srcScope !== "all") {
      const src = String(l.leadSource || "").toLowerCase();
      if (srcScope === "maps" && !src.includes("maps")) return false;
      if (srcScope === "linkedin" && !src.includes("linkedin")) return false;
      if (srcScope === "universal" && !src.includes("web")) return false;
    }

    // Domain Dropdown
    if (domainFilter !== "all") {
      const lDomain = l.sourceDomain || (l.website ? (new URL(l.website.startsWith("http") ? l.website : "http://" + l.website).hostname || "") : "");
      if (lDomain !== domainFilter) return false;
    }

    // Free-text Omni Search
    if (q) {
      const hay = (
        (l.name || "") + " " +
        (l.address || "") + " " +
        (l.phone || "") + " " +
        (l.email || "") + " " +
        (l.website || "") + " " +
        (l.category || "") + " " +
        (l.pixels || "") + " " +
        (l.cms || "") + " " +
        (l.leadSource || "") + " " +
        (l.sourceDomain || "") + " " +
        (Array.isArray(l.tags) ? l.tags.join(" ") : String(l.tags || "")) + " " +
        (Array.isArray(l.opportunityFlags) ? l.opportunityFlags.join(" ") : String(l.opportunityFlags || ""))
      ).toLowerCase();
      if (!hay.includes(q)) return false;
    }

    // Min inputs
    if (minScore > 0 && (parseInt(l.leadScore, 10) || 0) < minScore) return false;
    if (minR > 0 && (parseFloat(l.rating) || 0) < minR) return false;
    if (minRv > 0 && (parseInt(l.reviews, 10) || 0) < minRv) return false;

    // Age Presets
    const bAge = Number(l.businessAge) || 0;
    if (agePreset === "old_10" && bAge < 10) return false;
    if (agePreset === "old_5" && bAge < 5) return false;
    if (agePreset === "new_2" && (bAge > 2 || bAge === 0)) return false;
    if (agePreset === "new_1" && (bAge > 1 || bAge === 0)) return false;

    // Opportunity Dropdown
    if (opp !== "all") {
      const flags = Array.isArray(l.opportunityFlags) ? l.opportunityFlags.join(" ") : String(l.opportunityFlags || "");
      if (opp === "unclaimed" && (!l.claimed || /unclaimed/i.test(String(l.claimed)) || flags.includes("Unclaimed"))) { /* pass */ }
      else if (opp === "nowebsite" && !l.website) { /* pass */ }
      else if (opp === "nobooking" && !l.bookingLink && !l.reservationLink) { /* pass */ }
      else if (opp === "lowreviews" && (parseInt(String(l.reviews || "").replace(/[^\d]/g, ""), 10) || 0) < 15) { /* pass */ }
      else if (opp === "lowrating" && (parseFloat(l.rating) || 0) < 4.0) { /* pass */ }
      else return false;
    }

    // Follow-up
    if (followUpVal !== "all") {
      const currentFollow = l.followUp || "New";
      if (currentFollow !== followUpVal) return false;
    }

    // Checkbox Chips
    if (els.phone && els.phone.checked && !l.phone && !l.phone2) return false;
    if (els.email && els.email.checked && !l.email && !l.email2 && !l.email3) return false;
    if (els.pixel && els.pixel.checked && (!l.pixels || !String(l.pixels).trim())) return false;
    if (els.booking && els.booking.checked && !l.bookingLink && !l.reservationLink) return false;
    if (els.operational && els.operational.checked && /closed/i.test(String(l.status || ""))) return false;

    return true;
  });
}

// -------------------------------------------------------------
// RENDER TABLE
// -------------------------------------------------------------
function render() {
  const rows = filtered();
  const totalShown = rows.length;
  els.counts.textContent = `${totalShown.toLocaleString()} of ${leads.length.toLocaleString()} leads shown`;
  if (els.searchCount) els.searchCount.textContent = totalShown > 0 ? `${totalShown} match` : "";

  // Sort
  const sortMode = els.sortOrder ? els.sortOrder.value : "score_desc";
  let sortable = rows.slice();

  sortable.sort((a, b) => {
    if (sortMode === "score_desc") return (Number(b.leadScore) || 0) - (Number(a.leadScore) || 0);
    if (sortMode === "rating_desc") return (parseFloat(b.rating) || 0) - (parseFloat(a.rating) || 0);
    if (sortMode === "reviews_desc") return (parseInt(b.reviews, 10) || 0) - (parseInt(a.reviews, 10) || 0);
    if (sortMode === "age_desc") return (Number(b.businessAge) || 0) - (Number(a.businessAge) || 0);
    if (sortMode === "age_asc") return (Number(a.businessAge) || 0) - (Number(b.businessAge) || 0);
    if (sortMode === "name_asc") return String(a.name || "").localeCompare(String(b.name || ""));
    return 0;
  });

  // Page limit
  const pageSize = els.pageSizeSelect ? (els.pageSizeSelect.value === "all" ? sortable.length : parseInt(els.pageSizeSelect.value, 10)) : 100;
  const paged = sortable.slice(0, pageSize);

  // Render thead
  els.thead.innerHTML = "";
  const trHead = document.createElement("tr");

  // Select all checkbox
  const thSelect = document.createElement("th");
  thSelect.style.width = "36px";
  const chkAll = document.createElement("input");
  chkAll.type = "checkbox";
  chkAll.checked = paged.length > 0 && paged.every((l) => selectedLeadIds.has(getLeadId(l)));
  chkAll.addEventListener("change", () => {
    if (chkAll.checked) {
      paged.forEach((l) => selectedLeadIds.add(getLeadId(l)));
    } else {
      paged.forEach((l) => selectedLeadIds.delete(getLeadId(l)));
    }
    updateBulkToolbar();
    render();
  });
  thSelect.appendChild(chkAll);
  trHead.appendChild(thSelect);

  // Rest of columns
  const headerCols = [
    ["Business Name", "name"],
    ["Score & Grade", "leadScore"],
    ["Verification", "verification"],
    ["Source", "leadSource"],
    ["Category", "category"],
    ["City", "city"],
    ["Rating & Reviews", "rating"],
    ["Age", "businessAge"],
    ["Phone", "phone"],
    ["WhatsApp", "whatsapp"],
    ["Email", "email"],
    ["Website", "website"],
    ["GMB Claim", "gmbClaim"],
    ["Opportunities", "opportunityFlags"],
    ["CRM Status", "followUp"],
    ["Tags", "tags"],
    ["Actions", "actions"],
  ];

  for (const [title] of headerCols) {
    const th = document.createElement("th");
    th.textContent = title;
    trHead.appendChild(th);
  }
  els.thead.appendChild(trHead);

  // Render tbody
  els.tbody.innerHTML = "";

  if (paged.length === 0) {
    const emptyTr = document.createElement("tr");
    const emptyTd = document.createElement("td");
    emptyTd.colSpan = 16;
    emptyTd.className = "empty-state";
    emptyTd.innerHTML = `
      <span class="empty-icon">📭</span>
      <strong style="font-size:14px;display:block;margin-bottom:4px;color:var(--text-primary);">No Leads Match Your Criteria</strong>
      <p style="font-size:12px;color:var(--text-muted);">Try adjusting your search terms or relaxing quality filters.</p>
    `;
    emptyTr.appendChild(emptyTd);
    els.tbody.appendChild(emptyTr);
    return;
  }

  for (const lead of paged) {
    const leadId = getLeadId(lead);
    const isSelected = selectedLeadIds.has(leadId);

    const tr = document.createElement("tr");
    if (isSelected) tr.className = "selected-row";

    // 1. Checkbox
    const tdChk = document.createElement("td");
    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.checked = isSelected;
    chk.addEventListener("change", () => {
      if (chk.checked) selectedLeadIds.add(leadId);
      else selectedLeadIds.delete(leadId);
      updateBulkToolbar();
      render();
    });
    tdChk.appendChild(chk);
    tr.appendChild(tdChk);

    // 2. Business Name + Maps Pin
    const tdName = document.createElement("td");
    const nameWrap = document.createElement("div");
    nameWrap.style.display = "flex";
    nameWrap.style.alignItems = "center";
    nameWrap.style.gap = "6px";

    const nameStrong = document.createElement("strong");
    nameStrong.textContent = lead.name || "Unnamed Business";
    nameStrong.style.cursor = "pointer";
    nameStrong.style.color = "var(--text-primary)";
    nameStrong.addEventListener("click", () => openLeadDrawer(lead));
    nameWrap.appendChild(nameStrong);

    if (lead.mapsUrl) {
      const pinA = document.createElement("a");
      pinA.href = lead.mapsUrl;
      pinA.target = "_blank";
      pinA.title = "Open on Google Maps";
      pinA.textContent = "📍";
      pinA.style.textDecoration = "none";
      nameWrap.appendChild(pinA);
    }
    tdName.appendChild(nameWrap);
    tr.appendChild(tdName);

    // 3. Score & Grade Badge
    const tdScore = document.createElement("td");
    const grade = lead.leadGrade || "D";
    const scoreVal = lead.leadScore || 0;
    const clsMap = { "A+": "badge-aplus", "A": "badge-a", "B": "badge-b", "C": "badge-c", "D": "badge-d" };
    const spanScore = document.createElement("span");
    spanScore.className = "score-badge " + (clsMap[grade] || "badge-d");
    spanScore.textContent = `${scoreVal} ${grade}`;
    tdScore.appendChild(spanScore);
    tr.appendChild(tdScore);

    // Verification
    const tdVerif = document.createElement("td");
    if (lead.verification && lead.verification.overallScore !== undefined) {
      const { label, class: badgeClass, color } = getVerificationBadge(lead.verification.overallScore);
      const badge = document.createElement("span");
      badge.className = `score-badge ${badgeClass}`;
      badge.textContent = label;
      badge.style.fontSize = "11px";
      badge.style.padding = "3px 8px";
      badge.title = `${lead.verification.passedCount}/${lead.verification.totalChecks} checks passed • Score: ${lead.verification.overallScore}`;
      tdVerif.appendChild(badge);
    } else {
      tdVerif.innerHTML = '<span style="color:var(--text-muted);font-size:11px;">⏳ Not verified</span>';
    }
    tr.appendChild(tdVerif);

    // 4. Source
    const tdSrc = document.createElement("td");
    const srcSpan = document.createElement("span");
    const srcText = lead.leadSource || "Google Maps";
    srcSpan.className = "category-tag";
    if (srcText.includes("Maps")) srcSpan.textContent = "📍 Maps";
    else if (srcText.includes("LinkedIn")) srcSpan.textContent = "💼 LinkedIn";
    else srcSpan.textContent = "🌐 Web";
    tdSrc.appendChild(srcSpan);
    tr.appendChild(tdSrc);

    // 5. Category
    const tdCat = document.createElement("td");
    if (lead.category) {
      const catSpan = document.createElement("span");
      catSpan.className = "category-tag";
      catSpan.textContent = lead.category.length > 22 ? lead.category.slice(0, 20) + "…" : lead.category;
      catSpan.title = lead.category;
      tdCat.appendChild(catSpan);
    } else {
      tdCat.textContent = "—";
    }
    tr.appendChild(tdCat);

    // 6. City
    const tdCity = document.createElement("td");
    tdCity.textContent = lead.city || "—";
    if (lead.city) tdCity.title = [lead.address, lead.country].filter(Boolean).join(", ");
    tr.appendChild(tdCity);

    // 7. Rating & Reviews
    const tdRating = document.createElement("td");
    if (lead.rating || lead.reviews) {
      tdRating.innerHTML = `<span style="color:#eab308;font-weight:700;">★</span> ${lead.rating || "—"} <span style="color:var(--text-muted);font-size:11px;">(${lead.reviews || "0"})</span>`;
    } else {
      tdRating.textContent = "—";
    }
    tr.appendChild(tdRating);

    // 8. Business Age
    const tdAge = document.createElement("td");
    if (lead.businessAge && lead.businessAge > 0) {
      tdAge.innerHTML = `<span style="font-weight:600;color:var(--text-primary);">${lead.businessAge} yrs</span> <span style="color:var(--text-muted);font-size:10px;">(Est. ${lead.estYear || ""})</span>`;
    } else {
      tdAge.textContent = "—";
    }
    tr.appendChild(tdAge);

    // 8. Phone (Click-to-call)
    const tdPhone = document.createElement("td");
    if (lead.phone) {
      const aPhone = document.createElement("a");
      aPhone.href = "tel:" + lead.phone.replace(/[^\d+]/g, "");
      aPhone.textContent = lead.phone;
      aPhone.style.color = "var(--primary)";
      aPhone.style.fontWeight = "600";
      aPhone.style.textDecoration = "none";
      tdPhone.appendChild(aPhone);
    } else {
      tdPhone.innerHTML = '<span style="color:var(--text-muted);">—</span>';
    }
    tr.appendChild(tdPhone);

    // WhatsApp web link
    const tdWhatsApp = document.createElement("td");
    if (lead.phone) {
      const digits = lead.phone.replace(/[^\d]/g, "");
      const msg = encodeURIComponent("Hi, I found your business on Google Maps and wanted to connect.");
      const aWhatsApp = document.createElement("a");
      aWhatsApp.href = "https://wa.me/" + digits + "?text=" + msg;
      aWhatsApp.target = "_blank";
      aWhatsApp.textContent = "💬 Message";
      aWhatsApp.style.color = "#25d366";
      aWhatsApp.style.fontWeight = "600";
      aWhatsApp.style.textDecoration = "none";
      aWhatsApp.title = "Send WhatsApp message";
      tdWhatsApp.appendChild(aWhatsApp);
    } else {
      tdWhatsApp.innerHTML = '<span style="color:var(--text-muted);">—</span>';
    }
    tr.appendChild(tdWhatsApp);

    // 9. Email (Click-to-email)
    const tdEmail = document.createElement("td");
    if (lead.email) {
      const aEmail = document.createElement("a");
      aEmail.href = "mailto:" + lead.email;
      aEmail.textContent = lead.email.length > 20 ? lead.email.slice(0, 18) + "…" : lead.email;
      aEmail.title = lead.email;
      aEmail.style.color = "var(--emerald)";
      aEmail.style.fontWeight = "600";
      aEmail.style.textDecoration = "none";
      tdEmail.appendChild(aEmail);
    } else {
      tdEmail.innerHTML = '<span style="color:var(--text-muted);">—</span>';
    }
    tr.appendChild(tdEmail);

    // 10. Website
    const tdWeb = document.createElement("td");
    if (lead.website) {
      const aWeb = document.createElement("a");
      aWeb.href = lead.website.startsWith("http") ? lead.website : "https://" + lead.website;
      aWeb.target = "_blank";
      try {
        const u = new URL(aWeb.href);
        aWeb.textContent = u.hostname.replace(/^www\./, "");
      } catch (e) {
        aWeb.textContent = "Website ↗";
      }
      aWeb.style.color = "var(--primary)";
      aWeb.style.textDecoration = "none";
      tdWeb.appendChild(aWeb);
    } else {
      tdWeb.innerHTML = '<span class="opp-tag">Missing Web</span>';
    }
    tr.appendChild(tdWeb);

    // GMB Claim
    const tdGmb = document.createElement("td");
    if (lead.placeId) {
      const claimUrl = `https://business.google.com/add?place_id=${encodeURIComponent(lead.placeId)}`;
      const aGmb = document.createElement("a");
      aGmb.href = claimUrl;
      aGmb.target = "_blank";
      aGmb.textContent = "📍 Claim GMB";
      aGmb.style.color = "#4285f4";
      aGmb.style.fontWeight = "600";
      aGmb.style.textDecoration = "none";
      aGmb.title = "Claim this business on Google Maps";
      tdGmb.appendChild(aGmb);
    } else {
      tdGmb.innerHTML = '<span style="color:var(--text-muted);">—</span>';
    }
    tr.appendChild(tdGmb);

    // 11. Opportunities
    const tdOpp = document.createElement("td");
    const oppList = Array.isArray(lead.opportunityFlags) ? lead.opportunityFlags : [];
    if (oppList.length > 0) {
      for (const o of oppList.slice(0, 2)) {
        const oSpan = document.createElement("span");
        oSpan.className = "opp-tag";
        oSpan.textContent = o;
        tdOpp.appendChild(oSpan);
      }
      if (oppList.length > 2) {
        const moreSpan = document.createElement("span");
        moreSpan.className = "category-tag";
        moreSpan.textContent = `+${oppList.length - 2}`;
        tdOpp.appendChild(moreSpan);
      }
    } else {
      tdOpp.innerHTML = '<span style="color:var(--emerald);font-size:11px;font-weight:600;">✓ Solid</span>';
    }
    tr.appendChild(tdOpp);

    // 12. CRM Follow-Up Status Dropdown
    const tdFollow = document.createElement("td");
    const selFollow = document.createElement("select");
    selFollow.className = "status-select";
    for (const opt of FOLLOW_OPTIONS) {
      const optEl = document.createElement("option");
      optEl.value = opt;
      optEl.textContent = opt;
      selFollow.appendChild(optEl);
    }
    selFollow.value = lead.followUp || "New";
    selFollow.addEventListener("change", async () => {
      lead.followUp = selFollow.value;
      await persistLead(lead);
    });
    tdFollow.appendChild(selFollow);
    tr.appendChild(tdFollow);

    // 13. Editable Tags
    const tdTags = document.createElement("td");
    const tagInp = document.createElement("input");
    tagInp.className = "tag-input";
    tagInp.value = Array.isArray(lead.tags) ? lead.tags.join(", ") : String(lead.tags || "");
    tagInp.placeholder = "add tags…";
    tagInp.addEventListener("change", async () => {
      lead.tags = tagInp.value.split(",").map((t) => t.trim()).filter(Boolean);
      await persistLead(lead);
    });
    tdTags.appendChild(tagInp);
    tr.appendChild(tdTags);

    // 14. Action buttons
    const tdAct = document.createElement("td");
    tdAct.style.whiteSpace = "nowrap";

    const btnInspect = document.createElement("button");
    btnInspect.className = "row-btn btn-inspect";
    btnInspect.textContent = "🔍 Audit";
    btnInspect.addEventListener("click", () => openLeadDrawer(lead));
    tdAct.appendChild(btnInspect);

    const btnDel = document.createElement("button");
    btnDel.className = "row-btn";
    btnDel.style.color = "var(--rose)";
    btnDel.style.marginLeft = "4px";
    btnDel.textContent = "✕";
    btnDel.title = "Delete Lead";
    btnDel.addEventListener("click", async () => {
      leads = leads.filter((l) => l !== lead);
      selectedLeadIds.delete(leadId);
      await saveLeadsWithSegmentation(leads);
      updateKpiDeck();
      updateDomainDropdown();
      render();
    });
    tdAct.appendChild(btnDel);

    tr.appendChild(tdAct);
    els.tbody.appendChild(tr);
  }
}

function updateBulkToolbar() {
  const count = selectedLeadIds.size;
  if (count > 0) {
    els.bulkToolbar.style.display = "flex";
    els.selectedCountText.textContent = `${count} lead${count > 1 ? "s" : ""} selected`;
  } else {
    els.bulkToolbar.style.display = "none";
  }
}

// -------------------------------------------------------------
// LEAD INTELLIGENCE DRAWER
// -------------------------------------------------------------
function openLeadDrawer(lead) {
  activeDrawerLead = lead;
  els.drawerTitle.textContent = lead.name || "Business Intelligence";
  els.drawerSubtitle.textContent = `${lead.category || "General"} • ${lead.address || "Location unavailable"}`;

  const grade = lead.leadGrade || "D";
  const clsMap = { "A+": "badge-aplus", "A": "badge-a", "B": "badge-b", "C": "badge-c", "D": "badge-d" };
  els.drawerScoreBadge.className = "score-badge " + (clsMap[grade] || "badge-d");
  els.drawerScoreBadge.textContent = `${lead.leadScore || 0} / 100 (${grade})`;

  els.drawerAgeBadge.textContent = lead.businessAge ? `🏢 ${lead.businessAge} Years in Business (Est. ${lead.estYear || ""})` : "🏢 Age Unknown";

  // Opportunities list
  const opps = Array.isArray(lead.opportunityFlags) ? lead.opportunityFlags : [];
  els.drawerOppList.innerHTML = "";
  if (opps.length > 0) {
    opps.forEach((o) => {
      const sp = document.createElement("span");
      sp.className = "opp-tag";
      sp.textContent = `🚩 ${o}`;
      els.drawerOppList.appendChild(sp);
    });
  } else {
    els.drawerOppList.innerHTML = '<span style="color:var(--emerald);font-size:12px;font-weight:600;">✓ No critical opportunity deficiencies found</span>';
  }

  els.drawerRating.textContent = lead.rating ? `★ ${lead.rating} / 5.0` : "—";
  els.drawerReviews.textContent = lead.reviews ? `${lead.reviews} verified reviews` : "0";
  els.drawerClaimed.textContent = lead.claimed ? "Claimed Profile" : "⚠️ Unclaimed Profile";

  els.drawerPhone.textContent = lead.phone || "—";
  els.drawerPhone2.textContent = [lead.phone2, lead.phone3].filter(Boolean).join(", ") || "—";
  els.drawerEmail.textContent = lead.email || "—";
  els.drawerEmail2.textContent = [lead.email2, lead.email3].filter(Boolean).join(", ") || "—";
  els.drawerWebsite.innerHTML = lead.website ? `<a href="${lead.website}" target="_blank" style="color:var(--primary);">${lead.website}</a>` : "—";
  els.drawerGmbClaim.innerHTML = lead.placeId ? `<a href="https://business.google.com/add?place_id=${encodeURIComponent(lead.placeId)}" target="_blank" style="color:#4285f4;font-weight:600;">📍 Claim GMB →</a>` : "—";
  els.drawerAddress.textContent = lead.address || "—";
  els.drawerPlaceId.textContent = lead.placeId || "—";

  els.drawerCms.textContent = lead.cms || "Standard / Custom";
  els.drawerPixels.textContent = lead.pixels || "None detected";
  els.drawerAnalytics.textContent = lead.analytics || "None detected";
  els.drawerBooking.innerHTML = (lead.bookingLink || lead.reservationLink) ? `<a href="${lead.bookingLink || lead.reservationLink}" target="_blank" style="color:var(--primary);">Direct Booking URL ↗</a>` : "—";

  els.drawerAIPitch.textContent = "Click 'Generate with AI' to compose an instant, highly tailored B2B outreach pitch based on this business's specific opportunity signals.";

  els.drawerOverlay.style.display = "block";
}

function closeLeadDrawer() {
  els.drawerOverlay.style.display = "none";
  activeDrawerLead = null;
}

// -------------------------------------------------------------
// AI PITCH GENERATOR
// -------------------------------------------------------------
async function generateAIPitch() {
  if (!activeDrawerLead) return;
  els.drawerAIPitch.textContent = "Thinking... Composing personalized high-converting B2B outreach pitch...";

  const s = (await chrome.storage.local.get(K_SETTINGS)).gm_settings || {};
  const apiKey = s.llmApiKey || "";
  const model = s.llmModel || "llama-3.3-70b-versatile";

  const lead = activeDrawerLead;
  const opps = Array.isArray(lead.opportunityFlags) ? lead.opportunityFlags.join(", ") : "Standard review and SEO expansion";

  const prompt = `You are an expert B2B agency sales strategist. Write a short, punchy, ultra-personalized 3-sentence cold email pitch to the business owner of '${lead.name}' (${lead.category || "Local Business"} in ${lead.address || "their city"}).
Key Opportunities Found: ${opps}.
Rating: ${lead.rating || "N/A"} (${lead.reviews || 0} reviews). Website: ${lead.website || "Missing Website"}.
Include a clear, low-friction call-to-action (CTA). Keep it professional, empathetic, and direct.`;

  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: model,
        messages: [
          { role: "system", content: "You are a master B2B cold email copywriter. Return ONLY the cold email pitch text with no fluff or intro." },
          { role: "user", content: prompt },
        ],
        temperature: 0.7,
        max_tokens: 300,
      }),
    });

    if (!res.ok) {
      throw new Error(`API returned HTTP ${res.status}`);
    }

    const data = await res.json();
    const pitch = data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message.content : "Pitch generated.";
    els.drawerAIPitch.textContent = pitch.trim();
  } catch (e) {
    els.drawerAIPitch.textContent = `Could not generate pitch: ${e.message}. (Ensure your Groq API key is active in Settings).`;
  }
}

// -------------------------------------------------------------
// EXPORT HANDLERS
// -------------------------------------------------------------
function csvCell(v) {
  const s = String(v == null ? "" : v);
  return '"' + s.replace(/"/g, '""') + '"';
}

// ============================================================
// EXPORT TEMPLATES
// ============================================================
const EXPORT_TEMPLATES = {
  full: {
    label: "Full Export (All Fields)",
    columns: [
      "name", "leadScore", "leadGrade", "opportunityFlags", "businessAge", "estYear",
      "category", "rating", "reviews", "address", "street", "city", "state",
      "postalCode", "country", "phone", "phone2", "whatsapp", "email", "email2",
      "website", "gmbClaimUrl", "crmStatus", "tags", "hours", "placeId", "cid",
      "mapsUrl", "status", "claimed", "cms", "adPixels", "analytics", "bookingLink",
      "facebook", "instagram", "linkedin", "scrapedAt"
    ]
  },
  sales: {
    label: "Sales Outreach",
    columns: [
      "name", "phone", "whatsapp", "email", "email2", "website", "city", "state",
      "country", "category", "rating", "reviews", "leadScore", "leadGrade",
      "gmbClaimUrl", "followUp", "tags"
    ]
  },
  marketing: {
    label: "Marketing",
    columns: [
      "name", "category", "website", "facebook", "instagram", "linkedin",
      "twitter", "youtube", "tiktok", "rating", "reviews", "city", "state",
      "country", "adPixels", "analytics", "cms", "businessAge", "estYear",
      "leadScore", "leadGrade"
    ]
  },
  audit: {
    label: "Audit",
    columns: [
      "name", "phone", "email", "website", "address", "city", "state", "country",
      "claimed", "leadScore", "leadGrade", "rating", "reviews", "businessAge",
      "hours", "placeId", "cid", "mapsUrl", "status", "followUp", "tags"
    ]
  },
  minimal: {
    label: "Minimal",
    columns: [
      "name", "phone", "email", "website", "city", "state", "country",
      "category", "rating", "reviews"
    ]
  }


};

function getExportColumns(templateKey = "full") {
  const template = EXPORT_TEMPLATES[templateKey] || EXPORT_TEMPLATES.full;
  const fullCols = EXPORT_TEMPLATES.full.columns;
  const templateCols = template.columns;
  return fullCols.filter(c => templateCols.includes(c));
}

function getExportColsWithHeaders(templateKey = "full") {
  const cols = getExportColumns(templateKey);
  const exportCols = [
    ["Business Name", "name"], ["Lead Score", "leadScore"], ["Lead Grade", "leadGrade"],
    ["Opportunity Flags", "opportunityFlags"], ["Business Age", "businessAge"], ["Est. Year", "estYear"],
    ["Category", "category"], ["Rating", "rating"], ["Reviews", "reviews"],
    ["Address", "address"], ["Street", "street"], ["City", "city"], ["State", "state"],
    ["Postal Code", "postalCode"], ["Country", "country"],
    ["Phone", "phone"], ["Phone 2", "phone2"],
    ["WhatsApp", "whatsapp"], ["Email", "email"], ["Email 2", "email2"],
    ["Website", "website"], ["GMB Claim URL", "gmbClaimUrl"],
    ["CRM Status", "followUp"], ["Tags", "tags"], ["Hours", "hours"],
    ["Place ID", "placeId"], ["CID", "cid"], ["Maps URL", "mapsUrl"],
    ["Status", "status"], ["Claimed", "claimed"], ["CMS", "cms"],
    ["Ad Pixels", "pixels"], ["Analytics", "analytics"], ["Booking Link", "bookingLink"],
    ["Facebook", "facebook"], ["Instagram", "instagram"], ["LinkedIn", "linkedin"],
    ["Scraped At", "scrapedAt"],
  ];
  return exportCols.filter(([_, key]) => getExportColumns(templateKey).includes(key));
}

function getExportDataset(targetRows, templateKey = "full") {
  const exportCols = getExportColsWithHeaders(templateKey);
  const keys = exportCols.map((c) => c[1]);
  const headers = exportCols.map((c) => c[0]);

  const json = targetRows.map((l) => {
    const o = {};
    for (const [header, key] of exportCols) {
      let val = l[key];
      if (key === "whatsapp" && l.phone) {
        const digits = String(l.phone).replace(/[^\d]/g, "");
        val = `https://wa.me/${digits}?text=${encodeURIComponent("Hi, I found your business on Google Maps and wanted to connect.")}`;
      }
      if (key === "gmbClaimUrl" && l.placeId) {
        val = `https://business.google.com/add?place_id=${encodeURIComponent(l.placeId)}`;
      }
      o[header] = Array.isArray(val) ? val.join("; ") : (val == null ? "" : val);
    }
    return o;
  });

  return { exportCols, keys, headers, json };
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
}

function getSearchFilename(ext = "xlsx") {
  const rows = filtered();
  if (!rows.length) return `gm-leads-${stamp()}.${ext}`;
  const q = rows[0]?.query || "unknown-search";
  const safe = q.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `gm-leads-${safe}.${ext}`;
}

async function exportExcel(targetRows = filtered(), templateKey = "full", filename = getSearchFilename("xlsx")) {
  if (!targetRows.length) { alert("No leads to export."); return; }
  const { json } = getExportDataset(targetRows, templateKey);

  if (typeof XLSX !== "undefined" && XLSX.utils) {
    try {
      const ws = XLSX.utils.json_to_sheet(json);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Leads");
      const xlsx = XLSX.write(wb, { bookType: "xlsx", type: "array" });
      const blob = new Blob([xlsx], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      await chrome.downloads.download({ url, filename, saveAs: true });
      return;
    } catch (e) {
      console.warn("Excel export fallback:", e);
    }
  }
  exportCsv(targetRows, templateKey, filename.replace(".xlsx", ".csv"));
}

async function exportCsv(targetRows = filtered(), templateKey = "full", filename = getSearchFilename("csv")) {
  if (!targetRows.length) { alert("No leads to export."); return; }
  const { headers, keys } = getExportDataset(targetRows, templateKey);

  const lines = [headers.map(csvCell).join(",")];
  for (const l of targetRows) {
    lines.push(keys.map((k) => csvCell(Array.isArray(l[k]) ? l[k].join("; ") : l[k])).join(","));
  }
  const csv = "\uFEFF" + lines.join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  await chrome.downloads.download({ url, filename, saveAs: true });
}

async function exportJson(targetRows = filtered(), templateKey = "full", filename = getSearchFilename("json")) {
  if (!targetRows.length) { alert("No leads to export."); return; }
  const { json } = getExportDataset(targetRows, templateKey);
  const blob = new Blob([JSON.stringify(json, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  await chrome.downloads.download({ url, filename, saveAs: true });
}

async function syncToGoogleSheets(targetRows = filtered()) {
  if (!targetRows.length) { alert("No leads match current criteria."); return; }

  const settings = (await chrome.storage.local.get(K_SETTINGS)).gm_settings || {};
  let webhookUrl = settings.webhookUrl || "";

  if (!webhookUrl || !/^https?:\/\//i.test(webhookUrl)) {
    webhookUrl = prompt("Enter your Google Sheets Webhook / Apps Script URL:\n\n(Tip: In Google Sheets -> Extensions -> Apps Script -> Deploy as Web App)", webhookUrl || "");
    if (!webhookUrl) return;
  }

  const { headers, keys } = getExportDataset(targetRows);
  const rowsData = targetRows.map((l) => keys.map((k) => l[k] == null ? "" : String(l[k])));

  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({ action: "appendLeads", headers, rows: rowsData, count: targetRows.length }),
    });
    alert(`Successfully synced ${targetRows.length} leads directly to your Google Sheet!`);
  } catch (e) {
    alert("Google Sheets Sync Error: " + e.message);
  }
}

async function openVisualMap(targetRows = filtered()) {
  if (!targetRows.length) { alert("No leads to map."); return; }
  if (typeof buildMapHtml === "function") {
    const html = buildMapHtml(targetRows);
    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank");
  } else {
    alert("Visual map module is loading...");
  }
}

async function persistLead(updated) {
  const d = await chrome.storage.local.get(K_LEADS);
  const arr = d[K_LEADS] || [];
  const i = arr.findIndex((l) => l === updated || (l.placeId && l.placeId === updated.placeId) || (l.mapsUrl && l.mapsUrl === updated.mapsUrl));
  if (i >= 0) {
    arr[i] = updated;
    await saveLeadsWithSegmentation(arr);
  }
}

// -------------------------------------------------------------
// EVENT LISTENERS & SETUP
// -------------------------------------------------------------
// Quick Filter Pills
if (els.filterPills) {
  els.filterPills.addEventListener("click", (e) => {
    const pill = e.target.closest(".pill");
    if (!pill) return;
    els.filterPills.querySelectorAll(".pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    activeFilterPill = pill.dataset.filter || "all";
    render();
  });
}

// Inputs & dropdowns trigger render
[
  "filterSearch", "filterSource", "filterDomain", "filterOpportunity",
  "filterAgePreset", "filterFollowUp", "sortOrder", "filterLeadScore",
  "filterRating", "filterReviews", "filterPhone", "filterEmail",
  "filterPixel", "filterBooking", "filterOperational", "pageSizeSelect"
].forEach((id) => {
  const el = $(id);
  if (el) {
    el.addEventListener("input", render);
    el.addEventListener("change", render);
  }
});

// Top action buttons
function getSelectedTemplate() {
  const sel = document.getElementById("exportTemplate");
  return sel ? sel.value : "full";
}

els.btnExportXlsx.addEventListener("click", () => exportExcel(filtered(), getSelectedTemplate()));
els.btnExportCsv.addEventListener("click", () => exportCsv(filtered(), getSelectedTemplate()));
els.btnExportJson.addEventListener("click", () => exportJson(filtered(), getSelectedTemplate()));
els.btnGSheets.addEventListener("click", () => syncToGoogleSheets(filtered()));
els.btnVisualMap.addEventListener("click", () => openVisualMap(filtered()));
els.btnRefresh.addEventListener("click", loadLeads);

els.btnClearAll.addEventListener("click", async () => {
  if (confirm("Are you sure you want to delete ALL leads in your database? This action cannot be undone.")) {
    leads = [];
    selectedLeadIds.clear();
    await saveLeadsWithSegmentation([]);
    updateKpiDeck();
    updateDomainDropdown();
    updateBulkToolbar();
    render();
  }
});

// Bulk Toolbar actions
els.btnExportSelectedXlsx.addEventListener("click", () => {
  const selectedRows = leads.filter((l) => selectedLeadIds.has(getLeadId(l)));
  exportExcel(selectedRows, `gm-leads-selected-${stamp()}.xlsx`);
});

els.btnExportSelectedCsv.addEventListener("click", () => {
  const selectedRows = leads.filter((l) => selectedLeadIds.has(getLeadId(l)));
  exportCsv(selectedRows, `gm-leads-selected-${stamp()}.csv`);
});

els.btnDeleteSelected.addEventListener("click", async () => {
  if (confirm(`Delete ${selectedLeadIds.size} selected leads?`)) {
    leads = leads.filter((l) => !selectedLeadIds.has(getLeadId(l)));
    selectedLeadIds.clear();
    await saveLeadsWithSegmentation(leads);
    updateKpiDeck();
    updateDomainDropdown();
    updateBulkToolbar();
    render();
  }
});

els.btnMergeSelected.addEventListener("click", async () => {
  const selectedRows = leads.filter((l) => selectedLeadIds.has(getLeadId(l)));
  if (selectedRows.length < 2) {
    alert("Select at least 2 leads to merge.");
    return;
  }
  const merged = mergeLeads(selectedRows);
  if (merged) {
    leads = leads.filter((l) => !selectedLeadIds.has(getLeadId(l)));
    leads.push(merged);
    selectedLeadIds.clear();
    await saveLeadsWithSegmentation(leads);
    updateKpiDeck();
    updateDomainDropdown();
    updateBulkToolbar();
    render();
    alert(`Merged ${selectedRows.length} leads into 1.`);
  }
});

els.btnDeselectAll.addEventListener("click", () => {
  selectedLeadIds.clear();
  updateBulkToolbar();
  render();
});

// Verification Modal
const verifOverlay = $("#verifOverlay");
const verifContent = $("#verifContent");
const verifList = $("#verifList");
const verifSummary = $("#verifSummary");
const verifFilterScore = $("#verifFilterScore");
const verifSearch = $("#verifSearch");
const btnCloseVerif = $("#btnCloseVerif");
const btnExportVerifReport = $("#btnExportVerifReport");
const btnVerify = $("#btnVerify");

function openVerifModal() {
  if (!verifOverlay) return;
  buildVerifList();
  verifOverlay.style.display = "block";
}

function closeVerifModal() {
  if (verifOverlay) verifOverlay.style.display = "none";
}

function buildVerifList() {
  if (!verifList) return;
  const rows = filtered();
  const scoreFilter = verifFilterScore?.value || "all";
  const search = (verifSearch?.value || "").toLowerCase();

  verifList.innerHTML = "";
  let shown = 0, totalVerified = 0, totalPartial = 0, totalUnverified = 0, totalPending = 0;

  for (const lead of rows) {
    const name = (lead.name || "").toLowerCase();
    if (search && !name.includes(search)) continue;

    const v = lead.verification;
    if (!v || v.overallScore === undefined) {
      totalPending++;
      if (scoreFilter !== "all" && scoreFilter !== "pending") continue;
    } else if (v.overallScore >= 90) {
      totalVerified++;
      if (scoreFilter !== "all" && scoreFilter !== "verified") continue;
    } else if (v.overallScore >= 70) {
      totalPartial++;
      if (scoreFilter !== "all" && scoreFilter !== "partial") continue;
    } else {
      totalUnverified++;
      if (scoreFilter !== "all" && scoreFilter !== "unverified") continue;
    }
    shown++;

    const item = document.createElement("div");
    item.className = "verif-item";
    const score = v?.overallScore ?? -1;
    const { label, class: badgeClass, color } = getVerificationBadge(score >= 0 ? score : -1);
    
    let checksHtml = "";
    if (v?.results) {
      for (const [key, res] of Object.entries(v.results)) {
        const cls = res.passed ? "pass" : (res.issues?.length ? "fail" : "pending");
        const icon = res.passed ? "✅" : (res.issues?.length ? "❌" : "⏳");
        checksHtml += `<span class="verif-check ${cls}">${icon} ${res.label}: ${res.passed ? "OK" : (res.issues?.join(", ") || "—")}</span>`;
      }
    }

    item.innerHTML = `
      <div class="verif-header">
        <span class="verif-name">${lead.name || "Unnamed"}</span>
        <span class="verif-score" style="color:${score >= 90 ? '#10b981' : score >= 70 ? '#f59e0b' : score >= 0 ? '#ef4444' : '#64748b'}">${score >= 0 ? score : '—'}</span>
        <span class="verif-badge ${score >= 90 ? 'badge-verified' : score >= 70 ? 'badge-partial' : score >= 0 ? 'badge-unverified' : 'badge-pending'}">${score >= 90 ? 'Verified' : score >= 70 ? 'Partial' : score >= 0 ? 'Unverified' : 'Pending'}</span>
      </div>
      <div class="verif-checks">${checksHtml || '<span style="color:var(--text-muted);font-size:11px;">Run verification to see details</span>'}</div>
      <div class="verif-actions">
        <button class="btn" onclick="runSingleVerification('${getLeadId(lead).replace(/'/g, "\\'")}')">🔍 Re-verify</button>
        <button class="btn" onclick="openLeadDrawerById('${getLeadId(lead).replace(/'/g, "\\'")}')">🔍 Audit</button>
      </div>
    `;
    verifList.appendChild(item);
  }

  if (verifSummary) {
    verifSummary.textContent = `${rows.length} total • ${totalVerified} Verified • ${totalPartial} Partial • ${totalUnverified} Unverified • ${totalPending} Pending | Showing ${shown}`;
  }
}

async function runBulkVerification() {
  if (!btnVerify) return;
  btnVerify.disabled = true;
  btnVerify.textContent = "⏳ Verifying...";
  
  const rows = leads;
  let done = 0;
  
  for (const lead of rows) {
    try {
      const verification = await verifyLead(lead);
      lead.verification = verification;
      done++;
      if (done % 10 === 0) btnVerify.textContent = `⏳ Verifying... ${done}/${rows.length}`;
    } catch (e) {
      console.warn("Verification failed for", lead.name, e);
    }
  }
  
  await saveLeadsWithSegmentation(leads);
  render();
  btnVerify.disabled = false;
  btnVerify.textContent = "✅ Verify Data";
  buildVerifList();
  
  alert(`Verification complete! ${done} leads processed.`);
}

async function runSingleVerification(leadId) {
  const lead = leads.find(l => getLeadId(l) === leadId);
  if (!lead) return;
  try {
    const verification = await verifyLead(lead);
    lead.verification = verification;
    await saveLeadsWithSegmentation(leads);
    render();
    buildVerifList();
  } catch (e) {
    alert("Verification failed: " + e.message);
  }
}

function openLeadDrawerById(leadId) {
  const lead = leads.find(l => getLeadId(l) === leadId);
  if (lead) openLeadDrawer(lead);
}

async function exportVerificationReport() {
  const rows = filtered().filter(l => l.verification);
  if (!rows.length) { alert("No verified leads to export"); return; }
  
  const csvRows = [["Business Name", "Overall Score", "Status", "Phone", "Email", "Website", "Address", "City", "State", "Country", "Issues"]];
  for (const l of rows) {
    const v = l.verification;
    const issues = v?.results ? Object.values(v.results).flatMap(r => r.issues || []).join("; ") : "";
    csvRows.push([
      l.name, v?.overallScore || 0, 
      v?.overallScore >= 90 ? "Verified" : v?.overallScore >= 70 ? "Partial" : "Unverified",
      l.phone, l.email, l.website, l.address, l.city, l.state, l.country, issues
    ]);
  }
  const csv = "\uFEFF" + csvRows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  await chrome.downloads.download({ url, filename: `verification-report-${stamp()}.csv`, saveAs: true });
}

// Event listeners
if (btnVerify) btnVerify.addEventListener("click", runBulkVerification);
if (btnCloseVerif) btnCloseVerif.addEventListener("click", closeVerifModal);
if (verifOverlay) verifOverlay.addEventListener("click", (e) => { if (e.target === verifOverlay) closeVerifModal(); });
if (verifFilterScore) verifFilterScore.addEventListener("change", buildVerifList);
if (verifSearch) verifSearch.addEventListener("input", buildVerifList);
if (btnExportVerifReport) btnExportVerifReport.addEventListener("click", exportVerificationReport);

// Make functions globally accessible for inline onclick
window.runSingleVerification = runSingleVerification;
window.openLeadDrawerById = openLeadDrawerById;
window.runBulkVerification = runBulkVerification;
window.exportVerificationReport = exportVerificationReport;
window.getVerificationBadge = getVerificationBadge;

// Drawer actions
els.btnCloseDrawer.addEventListener("click", closeLeadDrawer);
els.drawerOverlay.addEventListener("click", (e) => {
  if (e.target === els.drawerOverlay) closeLeadDrawer();
});
els.btnGenAIPitch.addEventListener("click", generateAIPitch);

// Initial Load
loadLeads();