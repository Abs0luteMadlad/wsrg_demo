# WSRG AI Estimating Assistant — Project Overview

**Organisation:** WS Remedial Group (WSRG)  
**Purpose:** Internal AI tool that automates preliminary cost estimation for remedial construction projects.  
**Stack:** FastAPI (Python) · React + TypeScript · Tailwind CSS v4 · OpenRouter (Claude)

---

## What It Does

The tool has two estimation modes, selectable via a tab:

1. **PDF Scope** — Upload a tender or scope-of-work PDF. The AI extracts every line item, maps each to WSRG's rate schedule, and returns a fully costed estimate.

2. **Visual AI** — Upload up to 5 site photos. The AI performs a multi-step visual inspection: it identifies defects, maps them to WSRG's taxonomy, generates a targeted questionnaire, and compiles a commercial estimate grounded in Sydney Q2 2026 benchmark rates.

Both outputs can be exported to CSV.

---

## User Flow

### PDF Scope Tab
```
Upload PDF → POST /estimate → Itemised cost table → Export CSV
```

### Visual AI Tab (first visit)
```
Lead Gate Form → Submit details → localStorage flag set → Access granted
```

### Visual AI Tab (returning user)
```
localStorage flag detected → ImageWizard loads directly
```

### Visual AI Wizard (3 steps)
```
Step 1: Upload photos + set building type + optional PDF
    ↓ POST /intake
Step 2: Review AI findings audit cards + answer questionnaire
    ↓ POST /estimate/visual
Step 3: Full commercial breakdown + CSV export
```

---

## File Structure

```
wsrg_demo/
├── backend/
│   ├── main.py                  # FastAPI app — all endpoints
│   ├── rates.json               # WSRG benchmark rate schedule (prompt grounding)
│   ├── taxonomy.json            # WSRG taxonomy of services (prompt grounding)
│   ├── leads.xlsx               # Lead capture spreadsheet (auto-created, git-ignored)
│   ├── analysis.log             # Audit trail of AI visual findings (git-ignored)
│   ├── .env                     # OPENROUTER_API_KEY (git-ignored)
│   ├── requirements.txt         # Python dependencies
│   └── tests/
│       ├── conftest.py          # Pytest fixtures (FastAPI TestClient)
│       ├── test_image_utils.py  # Image compression tests
│       ├── test_intake.py       # /intake endpoint tests
│       ├── test_leads.py        # /leads endpoint tests
│       └── test_visual_estimate.py  # /estimate/visual tests
│
├── frontend/
│   ├── src/
│   │   ├── App.tsx              # Root — tab nav, localStorage gate, PDF flow
│   │   ├── index.css            # Tailwind v4 theme, design tokens, component classes
│   │   ├── components/
│   │   │   ├── ImageWizard.tsx  # 3-step visual AI inspection wizard
│   │   │   ├── LeadGateForm.tsx # Lead capture gate (shown once, remembered via localStorage)
│   │   │   └── ui/
│   │   │       └── orb-grid.tsx # Animated SVG radial-glow background
│   │   └── lib/
│   │       └── utils.ts         # Tailwind class merge helper (cn)
│   ├── tailwind.config.js       # Tailwind v4 config
│   ├── postcss.config.js        # PostCSS pipeline for Tailwind v4
│   └── .env                     # VITE_BACKEND_URL
│
├── docs/
│   └── superpowers/
│       ├── specs/
│       │   └── 2026-05-02-visual-ai-lead-gate-design.md
│       └── plans/
│           └── 2026-05-02-visual-ai-lead-gate.md
│
├── .gitignore
├── session_recap.md
└── PROJECT_OVERVIEW.md          # This file
```

---

## Backend

### Tech Stack
- **FastAPI** — async REST API
- **Uvicorn** — ASGI server
- **httpx** — async HTTP client for OpenRouter calls
- **pypdf** — PDF text extraction
- **Pillow** — image compression before sending to vision API
- **openpyxl** — read/write `leads.xlsx`
- **pydantic** — request/response validation
- **python-dotenv** — `.env` loading
- **pytest** — test suite (18 tests, all passing)

### Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/` | Health check |
| `POST` | `/estimate` | PDF → itemised cost estimate |
| `POST` | `/intake` | Site photos → defect findings + questionnaire |
| `POST` | `/estimate/visual` | Findings + answers → commercial estimate |
| `POST` | `/leads` | Lead capture → append row to `leads.xlsx` |

### `/estimate` — PDF Analysis
- Accepts: multipart PDF (max 10MB)
- Extracts text via pypdf
- Sends text to Claude with `rates.json` + `taxonomy.json` injected into system prompt
- Returns: `{ project_name, scope_summary, items[], total_estimate }`
- Demo mode: returns mock data when `OPENROUTER_API_KEY` is absent

### `/intake` — Visual Inspection
- Accepts: 1–5 images (JPEG/PNG/WEBP, max 10MB each) + `building_type` + `user_question` + optional PDF
- Compresses images to 1024px JPEG before encoding to base64
- Model: `anthropic/claude-sonnet-4-6` (vision capable)
- Returns: `{ findings[], questionnaire[] }`
- Findings include: defect, taxonomy_match, severity (Low/Medium/High/Critical), location, estimated_qty, notes
- Questionnaire always starts with 3 fixed items (building age, storeys, affected area) then 3–5 AI-generated follow-ups (max 8 total)
- Demo mode: returns hardcoded findings + questionnaire when no API key

### `/estimate/visual` — Visual Cost Compilation
- Accepts: JSON body with building_type, findings, questionnaire_answers, optional pdf_scope_summary
- Model: `anthropic/claude-3-haiku`
- Injects `rates.json` + `taxonomy.json` into system prompt
- Returns: same shape as `/estimate` — `{ project_name, scope_summary, items[], total_estimate }`
- Demo mode: returns mock estimate when no API key

### `/leads` — Lead Capture
- Accepts: `{ name, email, company, phone, role, consent: true }`
- Validates consent is `true` — returns `400` if false
- Pydantic validates required fields — returns `422` if missing
- Creates `leads.xlsx` with header row on first call (if file absent)
- Appends one row per submission: `Timestamp | Name | Email | Company | Phone | Role | Consent`
- Timestamp in ISO 8601 UTC
- File is relative to server working directory (`backend/leads.xlsx` when run normally)
- Logs each capture to `analysis.log`

### Grounding Data
- **`rates.json`** — WSRG trade categories with indicative AUD rate ranges per unit
- **`taxonomy.json`** — WSRG full taxonomy of services (maps defect types to service line items)
- Both injected verbatim into system prompts to eliminate rate hallucinations

### Error Handling
- `400` — Invalid input (e.g. consent=false, unsupported file type)
- `413` — File too large (>10MB)
- `422` — Missing required Pydantic fields
- `502` — OpenRouter API error or unavailability
- `504` — Timeout (90s limit on all LLM calls)

---

## Frontend

### Tech Stack
- **React 18** + **TypeScript**
- **Vite** — build tool
- **Tailwind CSS v4** — utility-first styles via PostCSS pipeline
- **axios** — HTTP client for backend calls
- **Lucide React** — icon library

### Design System

**Colour palette**
- Primary: `#0284c7` (sky blue)
- Accent/Magenta: aliased to primary in this build
- Foreground: `#0f172a` (slate-950)
- Background: `#ffffff`

**Component classes (defined in `index.css`)**
- `.glass-card` — white/80 backdrop-blur-xl, slate border, 2xl shadow, rounded-3xl
- `.btn-primary` — sky blue, shadow, hover lift, active scale, disabled states
- `.btn-secondary` — white, slate border, hover bg-slate-50
- `.loading-spinner` — spinning border ring (CSS animation)

**Typography**
- Font: Inter (sans), Geist Mono (mono)
- Labels: `text-[10px] font-black uppercase tracking-[0.2em]` pattern throughout
- Headings: `font-black tracking-tighter`

**Animation**
- Entry: `animate-in fade-in slide-in-from-bottom-6 duration-700`
- Background: `OrbGrid` — animated SVG with sky-blue radial glows on a subtle grid

### Components

#### `App.tsx`
- Root component
- Tab state: `'pdf' | 'image'`
- `hasSubmittedLead` state — initialised from `localStorage.getItem('wsrg_lead_submitted')` on mount
- PDF tab: upload → `POST /estimate` → results table + CSV export
- Visual AI tab: `hasSubmittedLead ? <ImageWizard /> : <LeadGateForm onSuccess={...} />`

#### `LeadGateForm.tsx`
- Shown once per browser (gated by `wsrg_lead_submitted` localStorage key)
- Fields: Full Name (required), Personal Email (required, format-validated on blur), Company/Organisation (required), Phone (optional), Your Role (required select)
- Role options: Project Manager · Quantity Surveyor · Builder / Contractor · Engineer · Architect · Other
- Consent checkbox (required): "I agree to receive updates, the WSRG weekly newsletter, and commercial communications from WS Remedial Group. You can unsubscribe at any time."
- Submit button disabled until all required fields valid + consent checked
- On submit: `POST /leads` → sets `wsrg_lead_submitted=true` in localStorage → calls `onSuccess()`
- **Fail-open**: if backend call fails, user still proceeds (error shown briefly, localStorage + onSuccess always fire in `finally` block)

#### `ImageWizard.tsx`
Three-step wizard, fully self-contained.

**Step 1 — Site Context & Assets**
- Building sector selector (Civil Infrastructure / Industrial Facilities / Commercial Buildings / Residential & Strata)
- Free-text visual focus / notes textarea
- Multi-image upload (drag area, max 5, thumbnail preview grid with remove button)
- Optional scope PDF attach
- Calls `POST /intake` on submit

**Step 2 — Visual Audit + Estimator Input**
- Left panel: finding cards per detected defect
  - Severity badge (Low/Medium/High/Critical with colour coding)
  - Defect name, taxonomy match, location, visual quantity, inspector notes
- Right panel: AI-generated questionnaire (text, number, select inputs)
- Calls `POST /estimate/visual` on submit

**Step 3 — Results**
- Summary stats: building sector, anomaly count, total estimate (AUD)
- Full itemised cost table: service line item, qty, unit, rate, subtotal
- Footer: "Contract Value (Excl. GST)" in dark banner
- CSV export + "New Site Audit" reset button

#### `OrbGrid` (`ui/orb-grid.tsx`)
- Animated SVG background
- Sky-blue radial glow orbs at grid intersections
- Rendered behind all content via `absolute` positioning and `z-0`

---

## Lead Capture

| Field | Required | Notes |
|---|---|---|
| Timestamp | auto | ISO 8601 UTC, added by backend |
| Name | yes | Full name |
| Email | yes | Personal email |
| Company | yes | Organisation name |
| Phone | no | Can be empty string |
| Role | yes | One of 6 options |
| Consent | yes | Always `"True"` (400 returned otherwise) |

**Storage:** `backend/leads.xlsx` — created automatically on first submission, git-ignored.  
**Viewing:** Open directly in Excel or any spreadsheet app.

---

## AI Models (via OpenRouter)

| Endpoint | Model | Why |
|---|---|---|
| `/intake` | `anthropic/claude-sonnet-4-6` | Vision capability required for image analysis |
| `/estimate` | `anthropic/claude-3-haiku` | Text-only, fast, cost-efficient |
| `/estimate/visual` | `anthropic/claude-3-haiku` | Text-only, fast, cost-efficient |

All calls have a 90-second timeout. Images are compressed to max 1024px JPEG (quality 85) before encoding, keeping per-analysis cost at approximately $0.01–$0.05.

---

## Environment Variables

**`backend/.env`**
```
OPENROUTER_API_KEY=sk-or-v1-...
```

**`frontend/.env`**
```
VITE_BACKEND_URL=http://localhost:8000
```

When `OPENROUTER_API_KEY` is absent, all three AI endpoints fall back to hardcoded demo data — the app is fully demoable without an API key.

---

## Running Locally

**Backend**
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload
# Runs on http://localhost:8000
```

**Frontend**
```bash
cd frontend
npm install
npm run dev
# Runs on http://localhost:5173
```

**Tests**
```bash
cd backend
pytest tests/ -v
# 18/18 passing
```

---

## Capabilities Summary

| Capability | Status |
|---|---|
| PDF tender → cost estimate | Live |
| Visual site photos → defect findings | Live |
| Visual findings → commercial estimate | Live |
| Sydney benchmark rate grounding | Live |
| WSRG taxonomy grounding | Live |
| Image auto-compression | Live |
| Lead capture gate (Visual AI) | Live |
| Lead storage to Excel | Live |
| CSV export (both modes) | Live |
| Demo mode (no API key) | Live |
| Audit log (`analysis.log`) | Live |
| 18-test backend suite | Live |
| TypeScript strict compilation | Live |

---

## Known Limitations & Planned Next Steps

- **OCR fallback** — Scanned PDFs fail text extraction; an OCR pipeline is not yet implemented
- **Batch comparison** — Multiple PDF tenders cannot yet be compared side-by-side
- **Authentication** — No auth/JWT; the tool is unprotected (suitable for internal/demo use only)
- **Lead deduplication** — Duplicate submissions from the same email are not currently filtered
- **No remote** — Git repository is local only; no remote configured
