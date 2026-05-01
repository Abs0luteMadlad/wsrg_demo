# Image-Based Defect Analysis — Design Spec

**Date:** 2026-05-01
**Project:** WSRG AI Estimating Assistant
**Status:** Approved

---

## Overview

Add a multi-modal image analysis flow to the WSRG AI Estimating Assistant. Estimators upload site photos (and optionally a PDF scope document) alongside a building type and a plain-language question. The system analyzes the images visually, returns structured defect findings, presents a short questionnaire to gather context, then generates a full cost estimate using WSRG's rate book and taxonomy.

The existing PDF-only `/estimate` endpoint is left untouched.

---

## Architecture

### Two new backend endpoints

**`POST /intake`** — Step 1

Accepts multipart form data:
- `images[]` — 1–5 photos (jpg/jpeg/png/webp); server-side compressed to max 1024px longest side at JPEG quality 85 using Pillow before base64 encoding
- `building_type` — one of: `Civil Infrastructure`, `Industrial Facilities`, `Commercial Buildings`, `Residential & Strata`
- `user_question` — free-text from the estimator
- `pdf` — optional scope document (same text extraction logic as existing `/estimate`)

Calls **Claude Sonnet 4.6** (`anthropic/claude-sonnet-4-6`) via OpenRouter (vision-capable).

Returns `IntakeResponse`: structured findings + a questionnaire composed of 3 fixed core questions and 3+ AI-generated targeted follow-ups based on what was found in the images/PDF.

---

**`POST /estimate/visual`** — Step 2

Accepts JSON (`VisualEstimateRequest`): findings + optional PDF summary + questionnaire answers.

Calls **Claude 3 Haiku** (`anthropic/claude-3-haiku`) via OpenRouter — text-only, images not re-sent.

Returns the existing `EstimateResponse` schema — CSV export works without changes.

---

### Data flow

```
User uploads → /intake (Claude Sonnet 4.6, vision)
                     ↓
              IntakeResponse (findings + questionnaire)
                     ↓
         User answers questionnaire
                     ↓
              /estimate/visual (Claude 3 Haiku, text)
                     ↓
              EstimateResponse (same schema as today)
```

---

## Data Models

### Backend (Python / Pydantic)

```python
class VisualFinding(BaseModel):
    defect: str                    # e.g. "Concrete spalling"
    taxonomy_match: str            # e.g. "Concrete Cancer Repair (Spall Repair)"
    severity: str                  # "Low" | "Medium" | "High" | "Critical"
    location: str                  # e.g. "Soffit, column 3"
    estimated_qty: Optional[str]   # AI best-guess from photo, e.g. "~8 sqm"
    notes: Optional[str]

class QuestionnaireItem(BaseModel):
    id: str                        # e.g. "q_building_age"
    question: str
    type: str                      # "text" | "number" | "select"
    options: Optional[List[str]]   # only for "select" type

class IntakeResponse(BaseModel):
    findings: List[VisualFinding]
    pdf_scope_summary: Optional[str]  # populated only if PDF was uploaded
    questionnaire: List[QuestionnaireItem]

class VisualEstimateRequest(BaseModel):
    building_type: str
    user_question: str
    findings: List[VisualFinding]
    pdf_scope_summary: Optional[str]
    questionnaire_answers: Dict[str, str]  # keyed by QuestionnaireItem.id
```

### Fixed core questionnaire items (always present)

| id | question | type |
|---|---|---|
| `q_building_age` | How old is the building (approximate years)? | number |
| `q_storeys` | How many storeys does the building have? | number |
| `q_affected_area` | What is the approximate total affected area (sqm)? | number |

Followed by 3–5 AI-generated items tailored to findings (capped at 5 to keep the form manageable). Examples:
- *"The soffit spalling appears overhead — is this a car park, balcony, or other structure?"*
- *"Are any of the identified cracks actively water-bearing?"*
- *"Has previous repair work been attempted in these areas?"*

### Frontend (TypeScript)

```typescript
interface VisualFinding {
  defect: string;
  taxonomy_match: string;
  severity: 'Low' | 'Medium' | 'High' | 'Critical';
  location: string;
  estimated_qty?: string;
  notes?: string;
}

interface QuestionnaireItem {
  id: string;
  question: string;
  type: 'text' | 'number' | 'select';
  options?: string[];
}

interface IntakeResponse {
  findings: VisualFinding[];
  pdf_scope_summary?: string;
  questionnaire: QuestionnaireItem[];
}

interface VisualEstimateRequest {
  building_type: string;
  user_question: string;
  findings: VisualFinding[];
  pdf_scope_summary?: string;
  questionnaire_answers: Record<string, string>;
}
```

---

## Frontend Wizard

### Tab structure

Two tabs at the top of the page:
- **PDF Scope** — existing flow, untouched
- **Image Analysis** — new wizard

### State machine

```
'upload' → 'analyzing' → 'questionnaire' → 'estimating' → 'results'
```

New state in `App.tsx`:
```typescript
type WizardStep = 'upload' | 'analyzing' | 'questionnaire' | 'estimating' | 'results';

const [step, setStep] = useState<WizardStep>('upload');
const [buildingType, setBuildingType] = useState<string>('');
const [userQuestion, setUserQuestion] = useState<string>('');
const [images, setImages] = useState<File[]>([]);
const [pdfFile, setPdfFile] = useState<File | null>(null);
const [intakeResult, setIntakeResult] = useState<IntakeResponse | null>(null);
const [answers, setAnswers] = useState<Record<string, string>>({});
const [result, setResult] = useState<EstimateResponse | null>(null);
```

### Step 1 — Upload

- Building type dropdown (4 WSRG sectors)
- Free-text question box
- Multi-image file input (max 5, jpg/png/webp)
- Optional PDF upload
- "Analyse Site" button → calls `/intake`, transitions to `analyzing`

### Step 2 — Questionnaire

- Summary banner: "X defects identified across Y taxonomy categories"
- If `findings` is empty: informational notice — "No defects were visually identified. Your answers will still generate an estimate."
- Renders questionnaire items as typed form fields (text input, number input, or select)
- "Generate Estimate" button → calls `/estimate/visual`, transitions to `estimating`

### Step 3 — Results

- Visual findings section (defect cards with severity badge + taxonomy match) rendered above the cost table
- Existing cost table and CSV export unchanged

---

## Model Strategy

| Endpoint | Model | Reason |
|---|---|---|
| `/intake` | `anthropic/claude-sonnet-4-6` | Vision-capable; best spatial reasoning and structured JSON output for defect taxonomy mapping |
| `/estimate/visual` | `anthropic/claude-3-haiku` | Text-only; cheap and sufficient once findings are already structured |
| `/estimate` (existing) | `anthropic/claude-3-haiku` | Unchanged |

**Local model pitch for privacy-conscious clients:** `Qwen2.5-VL-7B` via Ollama — best performing open-source vision model, runs on a workstation GPU, drop-in swap by changing the API base URL and model identifier.

**No fine-tuning required.** Claude Sonnet 4.6 has sufficient pre-trained knowledge of construction defects. WSRG-specific grounding is handled by injecting `taxonomy.json` and `rates.json` into the system prompt, same as the existing flow.

---

## Error Handling

### Frontend validation (before API call)

- No images → button disabled, inline message
- More than 5 images → trim to first 5, show notice listing removed files
- Invalid file type → filter at `onChange`, show list of rejected filenames
- Single image >10MB → reject with filename in message
- No building type selected → inline field error, block submission

### `/intake` errors

| Scenario | HTTP | User message |
|---|---|---|
| Corrupt/unreadable image | 400 | "Could not process [filename]. Please re-export and try again." |
| PDF with no extractable text | 400 | "PDF appears to be scanned. Text extraction failed — upload images only or use an OCR'd PDF." |
| No defects found in images | 200 | Empty `findings: []` — informational notice, questionnaire still shown |
| OpenRouter 429 | 502 | "Service is busy. Please wait 30 seconds and try again." |
| OpenRouter 5xx | 502 | "AI service is temporarily unavailable." |
| LLM malformed JSON | 500 | "Analysis failed to return structured data. Try again or reduce the number of images." |
| API key missing | 200 | Demo mode — mock `IntakeResponse` with realistic findings |
| Timeout (>90s) | 504 | "Analysis timed out. Try uploading fewer or smaller images." |

### `/estimate/visual` errors

| Scenario | HTTP | Behaviour |
|---|---|---|
| Empty questionnaire answers | 200 | Treated as `"Not provided"` — LLM flags uncertainty in notes |
| No taxonomy match for a finding | 200 | Item notes: `"No taxonomy match — manual review required"` |
| LLM malformed JSON | 500 | "Estimate generation failed. Please go back and try again." |

### Frontend error UX

- Step 1 errors: inline below the relevant field, no modals
- API errors during `analyzing` or `estimating`: red banner at top of current step with "Try Again" button; resets to that step only without wiping filled answers
- Refresh during wizard: resets to Step 1 with notice "Session was reset. Please re-upload your files." (no localStorage persistence needed for demo)

---

## Files Affected

```
backend/
  main.py           — two new endpoints, new Pydantic models, image compression utility
  requirements.txt  — add Pillow

frontend/src/
  App.tsx           — tab structure, wizard state machine, new step components
  index.css         — severity badge styles, finding card styles, tab styles
```

No new files required.
