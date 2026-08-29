# Papaya GMap Extractor v3.0.2

> **Google Maps & SERP B2B Lead Extractor** — A production-ready Chrome extension for extracting business leads from Google Maps and Google Search results with enterprise-grade features.

![Version](https://img.shields.io/badge/version-3.0.2-blue)
![Chrome](https://img.shields.io/badge/Chrome-MV3-green)
![License](https://img.shields.io/badge/license-MIT-green)

---

## 🚀 Features

### Core Extraction
- **Google Maps Feed** — Extract from list view cards (name, category, rating, reviews, address, phone, website)
- **Detail Panel** — Deep extraction (hours, social links, description, photos, attributes, booking links)
- **SERP 3-Pack** — Local pack extraction via `data-attrid` attributes (title, subtitle, address, phone, rating snippet)
- **Direct URLs** — Batch process place URLs

### Data Quality & Verification
- **Phone** → E.164 format (+91 for India, +1 US, +44 UK, etc.)
- **Email** → Regex validation + mailto: extraction
- **Website** → Redirect URL cleaning (google.com/url?q=), Google/social exclusion
- **Address** → Structured split (street, city, state, postal, country) with Indian state/city support
- **Verification Module** — 6 weighted checks (Phone 25%, Email 20%, Website 20%, Address 15%, Social 10%, Completeness 10%)
  - Bulk verification + single re-verify
  - Per-check breakdown (✅/❌/⏳)
  - CSV verification report export

### Deduplication & Merge
- **CID-first dedup** — Stable identifier from `1s0x...:0x<hex>` placeId hex
- **Merge UI** — "🔗 Merge Selected" in bulk toolbar (groups by CID → PlaceID → name+city)
- Field-level merge: non-empty preferred, longer text, max numbers for scores/ratings

### Export & Sync
| Template | Use Case | Columns |
|----------|----------|---------|
| **Full** | Complete backup | All 40+ fields |
| **Sales** | Outreach | Name, Phone, WhatsApp, Email, Website, City, Category, Score, GMB Claim |
| **Marketing** | Campaigns | Category, Website, Social, Pixels, Analytics, CMS, Rating |
| **Audit** | QA | Phone, Email, Website, Address, Claimed, Score, PlaceID, CID |
| **Minimal** | Quick view | Name, Phone, Email, Website, City, State, Country, Category, Rating |

- **Per-search files** — `gm-leads-{query}.xlsx` (same query updates same file)
- **Formats** — Excel (.xlsx), CSV, JSON
- **Google Sheets Sync** — Webhook/App Script integration
- **WhatsApp** — Column + `wa.me/<digits>?text=` export link
- **GMB Claim Link** — Column + Drawer + Export (`business.google.com/add?place_id=...`)

### Automation & Cloud
- **Auto-purge** — 30-day default (configurable 1/3/7/30 days or manual)
- **NeonDB Sync** — PostgreSQL cloud storage with auto-sync
- **Enrichment** — Website crawl for emails, phones, social, CMS, pixels, analytics, business age
- **Batch Queue** — Multiple search queries sequentially
- **Webhook** — Push leads to custom endpoint
- **AI Pitch Generator** — Groq/OpenAI/Custom LLM for personalized outreach

### Multi-System Support
- **Isolated storage** — `gm_{systemId}_{queryHash}_leads|run|seen|status`
- System fingerprint (UA + screen + timezone + language + cores)
- Query hash isolation
- Multiple systems + queries run simultaneously without conflicts

### UI/UX
- **HUD** — Indigo theme, live counters, progress bar, stop button
- **Popup** — Start/Stop, Download (template-aware), Viewer, Stop/Resume
- **Viewer** — Full Leads Manager with filters, bulk actions, verification modal, drawer details
- **HUD Auto-hide** — Session summary on complete

---

## 📦 Installation

### Method 1: Load Unpacked (Development)
1. Download `Papaya_GMap_Extractor_v3.0.2_Chromium.zip` from [Releases](https://github.com/designpapayapalette-JKR/Papaya-GMap-Extractor/releases)
2. Extract to a folder (e.g., `~/Papaya-GMap-Extractor/`)
3. Open Chrome → `chrome://extensions/`
3. Enable **Developer mode** (top right)
4. Click **Load unpacked** → Select extracted folder

### Method 2: Chrome Web Store (Coming Soon)
*Will be available on Chrome Web Store soon.*

---

## 🎯 Quick Start

### Google Maps Search
1. Go to `google.com/maps` → Search (e.g., "restaurants in Austin, TX")
2. Click extension icon → Configure:
   - **Max Leads** (default 50)
   - **Deep Details** → Click each card for hours/reviews/emails (slower, richer)
   - **Min Rating / Reviews** → Quality filters
3. Click **Start** → Watch HUD (bottom-right) for live progress
4. Click **Viewer** → Filter, verify, export

### Google SERP (Search Results)
1. Search on Google (e.g., "plumbers near me")
2. Local 3-pack appears → Extension auto-detects SERP mode
3. Same scraping flow

### Direct URLs
- Paste place URLs in "Direct URLs" box (one per line) → Import → Start

---

## ⚙️ Configuration

| Setting | Default | Description |
|---------|---------|-------------|
| **Max Leads** | 50 | Stop after N leads |
| **Scroll Pause** | 900ms | Delay between scrolls (avoid throttling) |
| **Deep Details** | Off | Click each card for hours/reviews/emails |
| **Min Rating** | 0 | Filter by Google rating |
| **Min Reviews** | 0 | Filter by review count |
| **Grid Sweep** | On | Auto grid search over map tiles |
| **Grid Depth** | 1 | Tile expansion depth |
| **Enrich After** | On | Website crawl after extraction |
| **Workers** | 3 | Parallel enrichment workers |
| **Auto-purge** | 30 days | NeonDB retention |
| **NeonDB** | Optional | PostgreSQL cloud sync |
| **Webhook** | Optional | Push leads to custom endpoint |

---

## 🔍 Verification System

Run verification from Viewer → **"✅ Verify Data"** button:

| Check | Weight | Pass Criteria |
|-------|--------|---------------|
| **Phone** | 25% | E.164 (+CC...), valid CC, plausible national number |
| **Email** | 20% | RFC format, non-generic domain, not role-based |
| **Website** | 20% | Valid URL, HTTPS, no Google redirect, not parked |
| **Address** | 15% | Street, city, state, postal, country present |
| **Social** | 10% | ≥2 platforms (FB/IG/LI/TW/YT/TikTok) |
| **Completeness** | 10% | ≥80% core fields populated |

**Scores:** ✅ Verified (90+) | ⚠️ Partial (70-89) | ❌ Unverified (<70) | ⏳ Pending

**Export:** CSV report with scores, status, and all issues per lead.

---

## 🔗 Merge Duplicates

1. Select multiple rows in Viewer (checkboxes)
2. Click **"🔗 Merge Selected"** in bulk toolbar
3. Groups by CID → PlaceID → name+city
4. Keeps best fields: non-empty, longer text, higher scores/numbers
5. Single merged lead replaces originals

---

## 📥 Export Examples

```bash
# Per-search file naming
gm-leads-restaurant-austin.xlsx
gm-leads-plumber-dallas.csv
gm-leads-cafe-mumbai.json

# Template selection in Viewer header dropdown
# → "Sales Outreach" → gm-leads-restaurant-austin.xlsx
# → "Marketing" → gm-leads-restaurant-austin-marketing.csv
```

---

## 🛡️ Multi-System Isolation

Each system + query combination gets its own database:

```
gm_<systemId>_<queryHash>_leads
gm_<systemId>_<queryHash>_run
gm_<systemId>_<queryHash>_seen
gm_<systemId>_<queryHash>_status
```

- **System ID** = fingerprint(UA + screen + timezone + language + cores)
- **Query Hash** = base64(query) truncated
- Multiple systems + different queries = zero conflicts

---

## 🛑 Stop & Resume

| Action | Behavior |
|--------|----------|
| **Stop button** | Graceful stop → saves all leads, seen, run state → HUD shows "Stopped by User" |
| **Close HUD** | Session summary: "Session: X extracted • Database: Y leads" |
| **Resume** | Auto-detects previous run → `tryResume()` restores state |
| **Page refresh** | Auto-resume if `gm_run.active = true` |

---

## 🐛 Troubleshooting

| Issue | Solution |
|-------|----------|
| "No leads extracted" | Check query format, ensure on google.com/maps or google.com/search |
| Phone missing | Enable Deep Details; some cards only show phone on click |
| Email missing | Enable Enrichment (website crawl) or Deep Details |
| Duplicate leads | Use "🔗 Merge Selected" in Viewer |
| Stop button not working | Refresh page, reload extension |
| Export empty | Check filters (Source, Rating, etc.) |

---

## 📄 License

MIT License — Free for commercial use.

---

## 🤝 Contributing

1. Fork the repo
2. Create feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open Pull Request

---

## 📞 Support

- **Issues** → [GitHub Issues](https://github.com/designpapayapalette-JKR/Papaya-GMap-Extractor/issues)
- **Discussions** → [GitHub Discussions](https://github.com/designpapayapalette-JKR/Papaya-GMap-Extractor/discussions)

---

**Built with ❤️ for B2B lead generation teams.**