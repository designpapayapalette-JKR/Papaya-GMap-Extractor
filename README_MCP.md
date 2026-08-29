# LeadPulse AI Pro — MCP Server Connector 🚀

This MCP (Model Context Protocol) connector allows AI models (**Claude Desktop**, **ChatGPT**, **Cursor IDE**, and **Antigravity**) to interact directly with your extracted Google Maps & LinkedIn leads.

---

## 🛠️ Provided MCP Tools

1. **`list_leads`**: Filter and retrieve leads by `minScore`, `minAge`, `missingWebsite`, `unclaimedOnly`, `opportunity`, `search`, and `sort`.
2. **`get_lead_stats`**: View high-level metrics (Total Leads, Average Lead Score, Hot Leads A/A+, Missing Website targets).
3. **`audit_website`**: Perform an on-the-fly AI Website Audit & Review on any URL.
4. **`export_leads`**: Export leads to `json`, `csv`, or `markdown` table reports directly into your conversation.

---

## 🔌 Connection Setup Guide

### 1. Claude Desktop Setup
1. Open your Claude Desktop configuration file:
   - **Windows**: `%APPDATA%\Claude\claude_desktop_config.json`
   - **Mac**: `~/Library/Application Support/Claude/claude_desktop_config.json`
2. Add the following entry under `"mcpServers"`:
```json
{
  "mcpServers": {
    "leadpulse-pro": {
      "command": "node",
      "args": [
        "D:/Data Extractor By PP/google-maps-extractor/mcp-server/index.js"
      ]
    }
  }
}
```
3. Restart Claude Desktop. The LeadPulse MCP tools will appear with a hammer icon in your chat window.

---

### 2. Cursor IDE Setup
1. Go to **Cursor Settings** -> **Features** -> **MCP Servers**.
2. Click **+ Add New MCP Server**.
3. Set **Name**: `leadpulse-pro`, **Type**: `command`.
4. Command: `node "D:/Data Extractor By PP/google-maps-extractor/mcp-server/index.js"`.

---

### 3. Antigravity / Gemini CLI Setup
The configuration is automatically recognized from `mcp_config.json` located at:
`D:/Data Extractor By PP/google-maps-extractor/mcp_config.json`

---

### 4. ChatGPT (Custom GPT Setup)
1. Use an MCP-to-OpenAI OpenAPI bridge or run the HTTP bridge script.
2. In ChatGPT **Custom GPT** -> **Actions**, paste the OpenAPI schema generated from `get_lead_stats` and `list_leads`.
