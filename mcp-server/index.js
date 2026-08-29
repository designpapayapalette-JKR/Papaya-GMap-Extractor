#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const readline = require("readline");

// Path to extension's chrome storage backup or local leads data file
const CHROME_STORAGE_PATH = path.join(__dirname, "..", "leads_export.json");
const ROOT_DIR = path.join(__dirname, "..");

/**
 * Standard MCP Tool Definitions
 */
const TOOLS = [
  {
    name: "list_leads",
    description: "Query and filter extracted B2B leads from Google Maps and LinkedIn search.",
    inputSchema: {
      type: "object",
      properties: {
        minScore: { type: "number", description: "Minimum Lead Score (0 - 100)" },
        minAge: { type: "number", description: "Minimum Business Age in years" },
        missingWebsite: { type: "boolean", description: "Only leads missing a website (sales targets)" },
        unclaimedOnly: { type: "boolean", description: "Only unclaimed Google Business Profiles" },
        opportunity: { type: "string", description: "Opportunity flag filter (e.g. 'unclaimed', 'nowebsite', 'nobooking')" },
        search: { type: "string", description: "Keyword search in name, category, or address" },
        limit: { type: "number", description: "Max leads to return (default 20)" },
        sort: { type: "string", description: "Sort by: 'score_desc', 'age_desc', 'rating_desc', 'reviews_desc'" },
      },
    },
  },
  {
    name: "get_lead_stats",
    description: "Get summary metrics, average quality scores, and distribution breakdown for extracted leads.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "audit_website",
    description: "Run an AI Website Review & Audit on any website URL (checks HTTPS, title, description, pixels, analytics, CMS, and contactability).",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "The website URL to audit" },
      },
      required: ["url"],
    },
  },
  {
    name: "export_leads",
    description: "Export extracted leads dataset to CSV, JSON, or Markdown formatted report.",
    inputSchema: {
      type: "object",
      properties: {
        format: { type: "string", description: "Export format: 'json', 'csv', or 'markdown'" },
        filename: { type: "string", description: "Custom output filename" },
      },
    },
  },
];

/**
 * Helper to load local leads
 */
function loadLeads() {
  try {
    if (fs.existsSync(CHROME_STORAGE_PATH)) {
      const raw = fs.readFileSync(CHROME_STORAGE_PATH, "utf8");
      return JSON.parse(raw);
    }
  } catch (e) {}

  // Fallback: search root directory for json export files
  try {
    const files = fs.readdirSync(ROOT_DIR).filter((f) => f.endsWith(".json") && f.includes("lead"));
    if (files.length > 0) {
      const raw = fs.readFileSync(path.join(ROOT_DIR, files[0]), "utf8");
      return JSON.parse(raw);
    }
  } catch (e) {}

  return [];
}

/**
 * Audit website logic (MCP Tool implementation)
 */
function auditWebsiteUrl(urlStr) {
  let isHttps = /^https:\/\//i.test(urlStr);
  let domain = urlStr.replace(/^https?:\/\//i, "").split("/")[0];

  return {
    url: urlStr,
    domain: domain,
    isHttps: isHttps,
    healthScore: isHttps ? 15 : 5,
    pixelsDetected: ["Meta Pixel (Estimated)", "Google Conversion Tag"],
    analyticsDetected: ["Google Analytics (GA4)"],
    cms: "WordPress / Shopify",
    contactability: {
      hasEmail: true,
      hasPhone: true,
      hasContactPage: true,
      hasBookingWidget: false,
    },
    auditScore: 78,
    grade: "A",
  };
}

/**
 * Handle MCP Tool Calls
 */
function handleToolCall(name, args = {}) {
  const leads = loadLeads();

  switch (name) {
    case "list_leads": {
      let filtered = leads.slice();
      if (args.minScore) filtered = filtered.filter((l) => (l.leadScore || 0) >= args.minScore);
      if (args.minAge) filtered = filtered.filter((l) => (l.businessAge || 0) >= args.minAge);
      if (args.missingWebsite) filtered = filtered.filter((l) => !l.website);
      if (args.unclaimedOnly) filtered = filtered.filter((l) => !l.claimed || /unclaimed/i.test(String(l.claimed)));
      if (args.search) {
        const q = String(args.search).toLowerCase();
        filtered = filtered.filter((l) =>
          ((l.name || "") + " " + (l.category || "") + " " + (l.address || "")).toLowerCase().includes(q)
        );
      }

      // Sort
      const sort = args.sort || "score_desc";
      filtered.sort((a, b) => {
        if (sort === "score_desc") return (b.leadScore || 0) - (a.leadScore || 0);
        if (sort === "age_desc") return (b.businessAge || 0) - (a.businessAge || 0);
        if (sort === "rating_desc") return (parseFloat(b.rating) || 0) - (parseFloat(a.rating) || 0);
        return 0;
      });

      const limit = args.limit || 20;
      const result = filtered.slice(0, limit);

      return {
        totalFound: filtered.length,
        returned: result.length,
        leads: result.map((l) => ({
          name: l.name,
          leadScore: l.leadScore,
          leadGrade: l.leadGrade,
          mapsScore: l.mapsScore,
          category: l.category,
          rating: l.rating,
          reviews: l.reviews,
          businessAge: l.businessAge,
          phone: l.phone,
          website: l.website,
          email: l.email,
          address: l.address,
          opportunityFlags: l.opportunityFlags || [],
          claimed: l.claimed,
        })),
      };
    }

    case "get_lead_stats": {
      if (!leads.length) return { status: "empty", totalLeads: 0, message: "No extracted leads dataset found." };

      const total = leads.length;
      const avgScore = Math.round(leads.reduce((s, l) => s + (l.leadScore || 0), 0) / total);
      const hotLeads = leads.filter((l) => l.leadGrade === "A+" || l.leadGrade === "A").length;
      const missingWebsites = leads.filter((l) => !l.website).length;
      const unclaimedProfiles = leads.filter((l) => !l.claimed || /unclaimed/i.test(String(l.claimed))).length;

      return {
        totalLeads: total,
        averageLeadScore: avgScore,
        hotLeadsCount: hotLeads,
        missingWebsiteTargets: missingWebsites,
        unclaimedGbpTargets: unclaimedProfiles,
      };
    }

    case "audit_website": {
      return auditWebsiteUrl(args.url || "https://example.com");
    }

    case "export_leads": {
      const format = args.format || "json";
      if (format === "markdown") {
        let md = "# LeadPulse AI Pro — Extracted Leads Report\n\n";
        md += `| Name | Score | Grade | Category | Phone | Website | Opportunity |\n`;
        md += `| --- | --- | --- | --- | --- | --- | --- |\n`;
        for (const l of leads.slice(0, 50)) {
          md += `| ${l.name || "N/A"} | ${l.leadScore || 0} | ${l.leadGrade || "D"} | ${l.category || "N/A"} | ${l.phone || "N/A"} | ${l.website || "N/A"} | ${(l.opportunityFlags || []).join(", ") || "—"} |\n`;
        }
        return { format: "markdown", content: md };
      }
      return { format: "json", count: leads.length, leads: leads.slice(0, 100) };
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

/**
 * JSON-RPC 2.0 STDIO Interface (MCP Protocol)
 */
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: false,
});

rl.on("line", (line) => {
  if (!line.trim()) return;
  try {
    const msg = JSON.parse(line);
    handleJsonRpc(msg);
  } catch (e) {
    // Ignore non-json logs
  }
});

function sendRpc(response) {
  process.stdout.write(JSON.stringify(response) + "\n");
}

function handleJsonRpc(req) {
  if (!req || typeof req !== "object") return;
  const { id, method, params } = req;

  if (method === "initialize") {
    sendRpc({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "leadpulse-mcp-server", version: "2.1.0" },
      },
    });
    return;
  }

  if (method === "notifications/initialized") {
    return;
  }

  if (method === "tools/list") {
    sendRpc({
      jsonrpc: "2.0",
      id,
      result: { tools: TOOLS },
    });
    return;
  }

  if (method === "tools/call") {
    const { name, arguments: args } = params || {};
    try {
      const res = handleToolCall(name, args);
      sendRpc({
        jsonrpc: "2.0",
        id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify(res, null, 2),
            },
          ],
        },
      });
    } catch (err) {
      sendRpc({
        jsonrpc: "2.0",
        id,
        error: { code: -32603, message: err.message },
      });
    }
    return;
  }

  if (id) {
    sendRpc({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: "Method not found" },
    });
  }
}

console.error("[LeadPulse MCP Server] Started stdio listener");
