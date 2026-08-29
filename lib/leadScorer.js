"use strict";

(function (global) {
  const CURRENT_YEAR = new Date().getFullYear();

  /**
   * Parse business age or establishment year from text strings.
   * Matches patterns like:
   *  - "10+ years in business", "5+ years in business", "25 years in business"
   *  - "Established 2005", "Est. 1998", "Founded in 2012", "Since 2010"
   *  - "In business since 2014", "Serving since 1995"
   *  - Copyright strings like "© 2008-2026" or "Copyright 2015"
   */
  function parseAgeFromText(text) {
    if (!text || typeof text !== "string") return { businessAge: 0, estYear: 0 };
    const str = text.trim();

    // 1. Check for explicit "X+ years in business" or "X years in business"
    const yrsMatch = str.match(/(\d+)\+?\s*years?\s*in\s*business/i);
    if (yrsMatch) {
      const yrs = parseInt(yrsMatch[1], 10);
      if (yrs > 0 && yrs < 150) {
        return { businessAge: yrs, estYear: CURRENT_YEAR - yrs };
      }
    }

    // 2. Check for "established/founded/est/since [in] YYYY"
    const estMatch = str.match(/(?:established|est\.?|founded|since|in business since|serving since)\s*(?:in\s*)?([12]\d{3})/i);
    if (estMatch) {
      const yr = parseInt(estMatch[1], 10);
      if (yr >= 1800 && yr <= CURRENT_YEAR) {
        return { businessAge: Math.max(0, CURRENT_YEAR - yr), estYear: yr };
      }
    }

    // 3. Check for copyright years "© 2005-2026" or "© 2010"
    const copyRangeMatch = str.match(/(?:©|copyright|\(c\))\s*([12]\d{3})\s*[-–—]\s*[12]\d{3}/i);
    if (copyRangeMatch) {
      const yr = parseInt(copyRangeMatch[1], 10);
      if (yr >= 1800 && yr <= CURRENT_YEAR) {
        return { businessAge: Math.max(0, CURRENT_YEAR - yr), estYear: yr };
      }
    }
    const copyMatch = str.match(/(?:©|copyright|\(c\))\s*([12]\d{3})/i);
    if (copyMatch) {
      const yr = parseInt(copyMatch[1], 10);
      if (yr >= 1800 && yr <= CURRENT_YEAR) {
        return { businessAge: Math.max(0, CURRENT_YEAR - yr), estYear: yr };
      }
    }

    return { businessAge: 0, estYear: 0 };
  }

  /**
   * Deep Google Maps Profile Scoring Engine (0 - 100)
   * Evaluates 5 core categories of Google Business Profile quality and generates B2B Opportunity Flags.
   */
  function calculateDeepMapsScore(lead) {
    if (!lead) {
      return {
        mapsScore: 0,
        mapsGrade: "D",
        mapsBreakdown: { reputation: 0, claimed: 0, richness: 0, conversion: 0, longevity: 0 },
        opportunityFlags: [],
      };
    }

    const opportunityFlags = [];

    // --- 1. Review Reputation & Engagement (Max 25 pts) ---
    let repPts = 0;
    const rating = parseFloat(lead.rating) || 0;
    const reviews = parseInt(String(lead.reviews || "").replace(/[^\d]/g, ""), 10) || 0;

    if (rating >= 4.8) repPts += 10;
    else if (rating >= 4.5) repPts += 8;
    else if (rating >= 4.0) repPts += 5;
    else if (rating >= 3.5) repPts += 2;
    else if (rating > 0 && rating < 3.5) {
      opportunityFlags.push("Low Rating (<4.0)");
    }

    if (reviews >= 500) repPts += 10;
    else if (reviews >= 100) repPts += 8;
    else if (reviews >= 30) repPts += 5;
    else if (reviews >= 10) repPts += 3;
    else if (reviews > 0) repPts += 1;

    if (reviews < 15) {
      opportunityFlags.push("Low Reviews (<15)");
    }

    // Check owner review responses in top reviews
    let ownerResponded = false;
    if (Array.isArray(lead.topReviews)) {
      ownerResponded = lead.topReviews.some(r => r.response && String(r.response).trim().length > 0);
    }
    if (ownerResponded) {
      repPts += 5;
    } else if (reviews >= 10) {
      opportunityFlags.push("Unresponsive Owner");
    }
    repPts = Math.min(25, repPts);

    // --- 2. Claimed & Verification Status (Max 15 pts) ---
    let claimedPts = 0;
    const claimedStr = String(lead.claimed || "").toLowerCase().trim();
    const isClaimed = lead.claimed === true || (/^(claimed|owner|verified)$/i.test(claimedStr) || (/claimed/i.test(claimedStr) && !/unclaimed/i.test(claimedStr)));
    if (isClaimed) {
      claimedPts = 15;
    } else {
      opportunityFlags.push("Unclaimed Profile");
    }

    // --- 3. Profile Richness & Media Quality (Max 20 pts) ---
    let richPts = 0;
    const photos = parseInt(String(lead.photosCount || "").replace(/[^\d]/g, ""), 10) || 0;
    if (photos >= 100) richPts += 7;
    else if (photos >= 30) richPts += 5;
    else if (photos >= 10) richPts += 3;
    else if (photos >= 1) richPts += 1;
    else {
      opportunityFlags.push("Low Photos (<10)");
    }

    if (lead.hours && String(lead.hours).trim().length > 5) richPts += 5;
    if (lead.category) richPts += 3;
    if (lead.description && String(lead.description).trim().length > 10) richPts += 2;
    if (lead.priceLevel) richPts += 3;
    richPts = Math.min(20, richPts);

    // --- 4. Action Links & Lead Conversion (Max 20 pts) ---
    let convPts = 0;
    if (lead.bookingLink || lead.reservationLink) convPts += 7;
    else opportunityFlags.push("No Booking Link");

    if (lead.menuLink || lead.orderLinks) convPts += 5;
    if (lead.phone && String(lead.phone).trim().length > 3) convPts += 5;
    if (lead.website && String(lead.website).trim().length > 3) convPts += 3;
    else opportunityFlags.push("Missing Website");

    convPts = Math.min(20, convPts);

    // --- 5. Attributes & Business Age (Max 20 pts) ---
    let longPts = 0;
    let bAge = parseInt(lead.businessAge, 10) || 0;
    if (!bAge || bAge <= 0) {
      const parsed = parseAgeFromText((lead.attributes || "") + " " + (lead.description || ""));
      bAge = parsed.businessAge;
    }

    if (bAge >= 10) longPts += 10;
    else if (bAge >= 5) longPts += 7;
    else if (bAge >= 2) longPts += 4;
    else if (bAge >= 1) longPts += 2;

    if (lead.attributes && String(lead.attributes).trim().length > 10) longPts += 10;
    longPts = Math.min(20, longPts);

    const totalMapsScore = Math.min(100, Math.round(repPts + claimedPts + richPts + convPts + longPts));

    let grade = "D";
    if (totalMapsScore >= 90) grade = "A+";
    else if (totalMapsScore >= 75) grade = "A";
    else if (totalMapsScore >= 50) grade = "B";
    else if (totalMapsScore >= 25) grade = "C";

    return {
      mapsScore: totalMapsScore,
      mapsGrade: grade,
      businessAge: bAge,
      mapsBreakdown: {
        reputation: repPts,
        claimed: claimedPts,
        richness: richPts,
        conversion: convPts,
        longevity: longPts,
      },
      opportunityFlags: opportunityFlags,
    };
  }

  /**
   * Performs a comprehensive Website Audit & Review on website data extracted from HTML.
   * Returns a Website Review Score (0-100), Grade, and detailed audit breakdown.
   */
  function auditWebsite(websiteData) {
    if (!websiteData || !websiteData.url) {
      return {
        score: 0,
        grade: "D",
        audited: false,
        breakdown: { health: 0, pixels: 0, analytics: 0, contact: 0, tech: 0, social: 0 },
      };
    }

    const url = String(websiteData.url || "").trim();
    const html = String(websiteData.html || "").toLowerCase();
    const title = String(websiteData.title || "").trim();
    const desc = String(websiteData.description || "").trim();
    const cms = String(websiteData.cms || "").trim();
    const analytics = Array.isArray(websiteData.analytics) ? websiteData.analytics : String(websiteData.analytics || "").split(",").map(s => s.trim()).filter(Boolean);
    const pixels = Array.isArray(websiteData.pixels) ? websiteData.pixels : String(websiteData.pixels || "").split(",").map(s => s.trim()).filter(Boolean);
    const emails = Array.isArray(websiteData.emails) ? websiteData.emails : [];
    const phones = Array.isArray(websiteData.phones) ? websiteData.phones : [];
    const social = websiteData.social || {};
    const contactPageUrl = String(websiteData.contactPageUrl || "").trim();

    // 1. Health & Security Review (Max 15 pts)
    let healthPts = 0;
    const isHttps = /^https:\/\//i.test(url);
    if (isHttps) healthPts += 5;
    if (title.length >= 5 && title.length <= 80) healthPts += 4;
    else if (title.length > 0) healthPts += 2;
    if (desc.length >= 10) healthPts += 3;
    if (html.includes("viewport") || html.includes("width=device-width")) healthPts += 3;
    healthPts = Math.min(15, healthPts);

    // 2. Ad & Tracking Pixels Review (Max 25 pts)
    let pixelPts = 0;
    const pixStr = pixels.join(" ").toLowerCase();
    if (pixStr.includes("meta pixel") || pixStr.includes("facebook")) pixelPts += 10;
    if (pixStr.includes("linkedin")) pixelPts += 8;
    if (pixStr.includes("tiktok")) pixelPts += 7;
    if (pixStr.includes("google ads") || pixStr.includes("conversion")) pixelPts += 7;
    if (pixStr.includes("twitter") || pixStr.includes("pinterest") || pixStr.includes("hubspot")) pixelPts += 5;
    if (pixelPts === 0) {
      if (/fbq\(|connect\.facebook\.net/i.test(html)) pixelPts += 10;
      if (/snap\.licdn\.com|linkedin\.com\/px/i.test(html)) pixelPts += 8;
      if (/analytics\.tiktok|ttq\.load/i.test(html)) pixelPts += 7;
    }
    pixelPts = Math.min(25, pixelPts);

    // 3. Analytics & UX Insights Review (Max 15 pts)
    let analyticsPts = 0;
    const anaStr = analytics.join(" ").toLowerCase();
    if (anaStr.includes("google analytics") || anaStr.includes("gtm")) analyticsPts += 8;
    if (anaStr.includes("clarity") || anaStr.includes("hotjar") || anaStr.includes("matomo")) analyticsPts += 7;
    if (analyticsPts === 0) {
      if (/googletagmanager\.com|gtag\(/i.test(html)) analyticsPts += 8;
      if (/clarity\.ms|hotjar\.com/i.test(html)) analyticsPts += 7;
    }
    analyticsPts = Math.min(15, analyticsPts);

    // 4. Contactability & Conversion Opportunities Review (Max 25 pts)
    let contactPts = 0;
    if (emails.length >= 1) contactPts += 10;
    if (emails.length >= 2) contactPts += 3;
    if (phones.length >= 1) contactPts += 5;
    if (contactPageUrl || /contact|reach-us|get-in-touch/i.test(html)) contactPts += 4;
    if (/calendly|acuity|opentable|mindbody|typeform|book-now|schedule/i.test(html)) contactPts += 3;
    contactPts = Math.min(25, contactPts);

    // 5. Tech Stack & CMS Quality Review (Max 10 pts)
    let techPts = 0;
    if (cms) techPts += 5;
    if (/shopify|woocommerce|magento|stripe|paypal|checkout/i.test(html) || cms === "Shopify" || cms === "WooCommerce") techPts += 5;
    techPts = Math.min(10, techPts);

    // 6. Social Media Integration Review (Max 10 pts)
    let socialPts = 0;
    let socialCount = 0;
    for (const k in social) {
      if (social[k] && String(social[k]).trim().length > 0) socialCount++;
    }
    if (socialCount >= 3) socialPts = 10;
    else if (socialCount === 2) socialPts = 7;
    else if (socialCount === 1) socialPts = 4;

    const totalScore = Math.min(100, Math.round(healthPts + pixelPts + analyticsPts + contactPts + techPts + socialPts));

    let grade = "D";
    if (totalScore >= 90) grade = "A+";
    else if (totalScore >= 75) grade = "A";
    else if (totalScore >= 50) grade = "B";
    else if (totalScore >= 25) grade = "C";

    return {
      score: totalScore,
      grade: grade,
      audited: true,
      isHttps,
      title,
      description: desc,
      cms,
      pixels,
      analytics,
      breakdown: {
        health: healthPts,
        pixels: pixelPts,
        analytics: analyticsPts,
        contact: contactPts,
        tech: techPts,
        social: socialPts,
      },
    };
  }

  /**
   * Main Lead Scoring function combining Deep Google Maps Profile + Website Review Audit
   */
  function calculateLeadScore(lead) {
    if (!lead) {
      return {
        leadScore: 0,
        leadGrade: "D",
        mapsScore: 0,
        mapsGrade: "D",
        websiteReview: null,
        opportunityFlags: [],
        scoreBreakdown: {},
      };
    }

    const mapsResult = calculateDeepMapsScore(lead);
    let webAudit = lead.websiteReview || null;

    // If website URL exists but audit not run, run audit
    if (lead.website && (!webAudit || !webAudit.audited)) {
      webAudit = auditWebsite({
        url: lead.website,
        html: (lead.websiteDescription || "") + " " + (lead.websiteTitle || "") + " " + (lead.attributes || ""),
        title: lead.websiteTitle || "",
        description: lead.websiteDescription || "",
        cms: lead.cms || "",
        analytics: lead.analytics || [],
        pixels: lead.pixels || [],
        emails: [lead.email, lead.email2, lead.email3].filter(Boolean),
        phones: [lead.phone, lead.phone2, lead.phone3].filter(Boolean),
        social: {
          facebook: lead.facebook,
          instagram: lead.instagram,
          linkedin: lead.linkedin,
          twitter: lead.twitter,
          youtube: lead.youtube,
          tiktok: lead.tiktok,
        },
        contactPageUrl: lead.contactPageUrl || "",
      });
    }

    let finalScore = mapsResult.mapsScore;
    if (webAudit && webAudit.audited && webAudit.score > 0) {
      // 45% weight on Google Maps Profile + 55% weight on Website Review Audit
      finalScore = Math.round(0.45 * mapsResult.mapsScore + 0.55 * webAudit.score);
    }

    finalScore = Math.min(100, Math.max(0, finalScore));

    let grade = "D";
    if (finalScore >= 90) grade = "A+";
    else if (finalScore >= 75) grade = "A";
    else if (finalScore >= 50) grade = "B";
    else if (finalScore >= 25) grade = "C";

    return {
      leadScore: finalScore,
      leadGrade: grade,
      mapsScore: mapsResult.mapsScore,
      mapsGrade: mapsResult.mapsGrade,
      mapsBreakdown: mapsResult.mapsBreakdown,
      websiteReview: webAudit,
      businessAge: mapsResult.businessAge || lead.businessAge || 0,
      estYear: lead.estYear || 0,
      opportunityFlags: mapsResult.opportunityFlags || [],
      scoreBreakdown: webAudit && webAudit.breakdown ? webAudit.breakdown : mapsResult.mapsBreakdown,
    };
  }

  /**
   * Helper to attach/update lead scoring fields on a lead object.
   */
  function scoreLead(lead) {
    if (!lead) return lead;
    const result = calculateLeadScore(lead);
    lead.leadScore = result.leadScore;
    lead.leadGrade = result.leadGrade;
    lead.mapsScore = result.mapsScore;
    lead.mapsGrade = result.mapsGrade;
    lead.mapsBreakdown = result.mapsBreakdown;
    if (result.websiteReview) lead.websiteReview = result.websiteReview;
    if (result.businessAge > 0) lead.businessAge = result.businessAge;
    if (result.estYear > 0) lead.estYear = result.estYear;
    lead.opportunityFlags = result.opportunityFlags;
    lead.scoreBreakdown = result.scoreBreakdown;
    return lead;
  }

  /**
   * AI Brain (LLM) Lead Evaluation Engine
   * Connects to Groq, OpenAI, or custom LLM endpoints to perform deep B2B scoring, buying signal detection, and pitch generation.
   */
  async function evaluateWithLLMBrain(lead, options = {}) {
    if (!lead) return null;
    const apiKey = options.llmApiKey || "";
    const provider = options.llmProvider || "groq";
    const model = options.llmModel || "llama-3.3-70b-versatile";
    let endpoint = options.llmBaseUrl || "https://api.groq.com/openai/v1/chat/completions";

    if (provider === "groq" && (!endpoint || !endpoint.includes("/chat/completions"))) {
      endpoint = "https://api.groq.com/openai/v1/chat/completions";
    } else if (provider === "openai" && (!endpoint || !endpoint.includes("/chat/completions"))) {
      endpoint = "https://api.openai.com/v1/chat/completions";
    }

    const leadInfo = {
      name: lead.name,
      category: lead.category,
      rating: lead.rating,
      reviews: lead.reviews,
      address: lead.address,
      website: lead.website,
      phone: lead.phone,
      email: lead.email,
      businessAge: lead.businessAge,
      opportunityFlags: lead.opportunityFlags,
      cms: lead.cms || (lead.websiteReview && lead.websiteReview.cms),
      pixels: lead.pixels || (lead.websiteReview && lead.websiteReview.pixels),
      attributes: lead.attributes,
    };

    const prompt = `You are a Senior B2B Sales & Growth Architect. Analyze the following lead profile and generate a high-converting B2B intelligence report.
Lead Profile: ${JSON.stringify(leadInfo)}

Respond strictly in valid JSON format with no extra text or markdown wrappers:
{
  "llmScore": 88,
  "llmGrade": "A",
  "buyingSignals": ["Missing Website - High Web Dev Opportunity", "Unclaimed GBP Profile"],
  "outreachPitch": "Tailored 2-sentence cold outreach email pitch for this business owner",
  "summary": "Brief 1-sentence growth summary"
}`;

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: model,
          messages: [
            { role: "system", content: "You respond only in valid JSON." },
            { role: "user", content: prompt },
          ],
          temperature: 0.3,
          max_tokens: 300,
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`LLM API returned ${res.status}: ${errText.slice(0, 100)}`);
      }

      const json = await res.json();
      const content = json.choices && json.choices[0] && json.choices[0].message ? json.choices[0].message.content : "";
      const cleaned = content.replace(/```json/gi, "").replace(/```/g, "").trim();
      const parsed = JSON.parse(cleaned);

      lead.llmScore = parsed.llmScore || lead.leadScore || 80;
      lead.llmGrade = parsed.llmGrade || lead.leadGrade || "B";
      lead.buyingSignals = parsed.buyingSignals || [];
      lead.outreachPitch = parsed.outreachPitch || "";
      lead.llmSummary = parsed.summary || "";

      return parsed;
    } catch (e) {
      console.warn("LLM Evaluation warning:", e.message);
      return null;
    }
  }

  global.parseAgeFromText = parseAgeFromText;
  global.auditWebsite = auditWebsite;
  global.calculateDeepMapsScore = calculateDeepMapsScore;
  global.calculateMapsScore = calculateDeepMapsScore;
  global.calculateLeadScore = calculateLeadScore;
  global.scoreLead = scoreLead;
  global.evaluateWithLLMBrain = evaluateWithLLMBrain;
})(typeof globalThis !== "undefined" ? globalThis : this);
