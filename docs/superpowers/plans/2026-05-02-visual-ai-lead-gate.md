# Visual AI Lead Gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gate the Visual AI tab behind a one-time lead capture form that saves submissions to `backend/leads.xlsx` and remembers returning users via localStorage.

**Architecture:** A new `LeadGateForm` React component replaces `<ImageWizard />` on the Visual AI tab until the user submits their details. On submit, the frontend POSTs to a new `POST /leads` FastAPI endpoint which appends a row to a local Excel file using `openpyxl`. A localStorage flag (`wsrg_lead_submitted`) ensures the form only appears once per browser.

**Tech Stack:** FastAPI + openpyxl (backend), React + TypeScript + Tailwind CSS (frontend), axios (HTTP), localStorage (session memory)

---

## File Map

| Action | Path | Responsibility |
|---|---|---|
| Modify | `backend/requirements.txt` | Add `openpyxl` |
| Modify | `backend/main.py` | Add `LeadRequest` model + `POST /leads` endpoint |
| Create | `backend/tests/test_leads.py` | Tests for `/leads` endpoint |
| Create | `frontend/src/components/LeadGateForm.tsx` | Lead capture form component |
| Modify | `frontend/src/App.tsx` | localStorage check + conditional render |
| Modify | `.gitignore` | Ignore `backend/leads.xlsx` (contains PII) |

---

## Task 1: Add openpyxl and git-ignore leads.xlsx

**Files:**
- Modify: `backend/requirements.txt`
- Modify: `.gitignore`

- [ ] **Step 1: Add openpyxl to requirements.txt**

Open `backend/requirements.txt` and add `openpyxl` as a new line:

```
fastapi
uvicorn
python-multipart
pypdf
httpx
python-dotenv
Pillow
pytest
openpyxl
```

- [ ] **Step 2: Install the new dependency**

Run from the `backend/` directory:

```
pip install openpyxl
```

Expected: `Successfully installed openpyxl-...`

- [ ] **Step 3: Git-ignore leads.xlsx**

Open `.gitignore` at the repo root and add:

```
# Lead capture data (PII — never commit)
backend/leads.xlsx
```

- [ ] **Step 4: Commit**

```bash
git add backend/requirements.txt .gitignore
git commit -m "chore: add openpyxl dependency and ignore leads.xlsx"
```

---

## Task 2: Write failing tests for POST /leads

**Files:**
- Create: `backend/tests/test_leads.py`

- [ ] **Step 1: Create the test file**

Create `backend/tests/test_leads.py` with the following content:

```python
import openpyxl
from pathlib import Path


def test_post_leads_returns_200_and_creates_file(client, tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    payload = {
        "name": "Jane Smith",
        "email": "jane@acme.com",
        "company": "Acme Corp",
        "phone": "0400000000",
        "role": "Project Manager",
        "consent": True,
    }
    response = client.post("/leads", json=payload)
    assert response.status_code == 200
    assert (tmp_path / "leads.xlsx").exists()


def test_post_leads_appends_row_with_correct_data(client, tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    payload = {
        "name": "John Builder",
        "email": "john@build.com",
        "company": "Build Co",
        "phone": "",
        "role": "Builder / Contractor",
        "consent": True,
    }
    client.post("/leads", json=payload)
    wb = openpyxl.load_workbook(tmp_path / "leads.xlsx")
    ws = wb.active
    assert ws.max_row == 2  # header + 1 data row
    row = list(ws.iter_rows(min_row=2, values_only=True))[0]
    assert row[1] == "John Builder"
    assert row[2] == "john@build.com"
    assert row[3] == "Build Co"
    assert row[5] == "Builder / Contractor"


def test_post_leads_appends_multiple_rows(client, tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    payload = {
        "name": "A",
        "email": "a@a.com",
        "company": "A Corp",
        "phone": "",
        "role": "Engineer",
        "consent": True,
    }
    client.post("/leads", json=payload)
    client.post("/leads", json=payload)
    wb = openpyxl.load_workbook(tmp_path / "leads.xlsx")
    assert wb.active.max_row == 3  # header + 2 data rows


def test_post_leads_missing_name_returns_422(client):
    payload = {
        "email": "jane@acme.com",
        "company": "Acme",
        "phone": "",
        "role": "Engineer",
        "consent": True,
    }
    response = client.post("/leads", json=payload)
    assert response.status_code == 422


def test_post_leads_consent_false_returns_400(client, tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    payload = {
        "name": "Jane",
        "email": "jane@acme.com",
        "company": "Acme",
        "phone": "",
        "role": "Engineer",
        "consent": False,
    }
    response = client.post("/leads", json=payload)
    assert response.status_code == 400
```

- [ ] **Step 2: Run the tests to confirm they fail**

Run from the `backend/` directory:

```
pytest tests/test_leads.py -v
```

Expected: 5 FAILED (endpoint does not exist yet — `404` or `AttributeError`)

- [ ] **Step 3: Commit the failing tests**

```bash
git add backend/tests/test_leads.py
git commit -m "test: add failing tests for POST /leads endpoint"
```

---

## Task 3: Implement POST /leads in main.py

**Files:**
- Modify: `backend/main.py`

- [ ] **Step 1: Add imports at the top of main.py**

The file already imports from `pathlib` implicitly via `os`. Add `openpyxl` and `datetime` imports. Find the existing import block (lines 1–14) and add two lines:

```python
from datetime import datetime, timezone
import openpyxl
from pathlib import Path
```

Place them after the existing `from typing import ...` line.

- [ ] **Step 2: Add the LEADS_FILE constant and LEADS_HEADERS**

After the `MAX_FILE_SIZE` constant on line 41, add:

```python
LEADS_FILE = Path("leads.xlsx")
LEADS_HEADERS = ["Timestamp", "Name", "Email", "Company", "Phone", "Role", "Consent"]
```

- [ ] **Step 3: Add the LeadRequest Pydantic model**

After the `VisualEstimateRequest` model (after line ~91), add:

```python
class LeadRequest(BaseModel):
    name: str
    email: str
    company: str
    phone: Optional[str] = ""
    role: str
    consent: bool
```

- [ ] **Step 4: Add the POST /leads endpoint**

Add this endpoint before the `@app.get("/")` root endpoint:

```python
@app.post("/leads", status_code=200)
async def capture_lead(lead: LeadRequest):
    if not lead.consent:
        raise HTTPException(status_code=400, detail="Marketing consent is required.")

    if not LEADS_FILE.exists():
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.append(LEADS_HEADERS)
        wb.save(LEADS_FILE)

    wb = openpyxl.load_workbook(LEADS_FILE)
    ws = wb.active
    ws.append([
        datetime.now(timezone.utc).isoformat(),
        lead.name,
        lead.email,
        lead.company,
        lead.phone or "",
        lead.role,
        str(lead.consent),
    ])
    wb.save(LEADS_FILE)
    logger.info(f"Lead captured: {lead.email} — {lead.company}")
    return {"status": "ok"}
```

- [ ] **Step 5: Run all backend tests**

```
pytest tests/ -v
```

Expected: 18 PASSED (13 existing + 5 new). If any of the 13 existing tests broke, check that the new imports and constants were inserted without disturbing the rest of the file.

- [ ] **Step 6: Commit**

```bash
git add backend/main.py
git commit -m "feat: add POST /leads endpoint — appends to leads.xlsx via openpyxl"
```

---

## Task 4: Build LeadGateForm component

**Files:**
- Create: `frontend/src/components/LeadGateForm.tsx`

- [ ] **Step 1: Create LeadGateForm.tsx**

Create `frontend/src/components/LeadGateForm.tsx` with the full content below. This component is self-contained — it owns all form state, validation, and the backend call.

```tsx
import { useState } from 'react';
import axios from 'axios';
import { UserCircle2, AlertCircle } from 'lucide-react';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8000';

const ROLES = [
  'Project Manager',
  'Quantity Surveyor',
  'Builder / Contractor',
  'Engineer',
  'Architect',
  'Other',
];

interface LeadGateFormProps {
  onSuccess: () => void;
}

interface FormState {
  name: string;
  email: string;
  company: string;
  phone: string;
  role: string;
  consent: boolean;
}

interface FormErrors {
  name?: string;
  email?: string;
  company?: string;
  role?: string;
}

function validate(form: FormState): FormErrors {
  const errors: FormErrors = {};
  if (!form.name.trim()) errors.name = 'Name is required.';
  if (!form.email.trim()) {
    errors.email = 'Email is required.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
    errors.email = 'Enter a valid email address.';
  }
  if (!form.company.trim()) errors.company = 'Company is required.';
  if (!form.role) errors.role = 'Please select your role.';
  return errors;
}

const inputClass =
  'w-full px-4 py-3 rounded-2xl border border-slate-200 bg-white/60 text-slate-900 text-sm font-medium placeholder-slate-300 focus:outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/10 transition-all';

const labelClass =
  'block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2';

export default function LeadGateForm({ onSuccess }: LeadGateFormProps) {
  const [form, setForm] = useState<FormState>({
    name: '',
    email: '',
    company: '',
    phone: '',
    role: '',
    consent: false,
  });
  const [touched, setTouched] = useState<Partial<Record<keyof FormState, boolean>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const errors = validate(form);
  const isValid = Object.keys(errors).length === 0 && form.consent;

  const set =
    (field: keyof FormState) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const value =
        e.target.type === 'checkbox'
          ? (e.target as HTMLInputElement).checked
          : e.target.value;
      setForm((prev) => ({ ...prev, [field]: value }));
    };

  const blur = (field: keyof FormState) => () =>
    setTouched((prev) => ({ ...prev, [field]: true }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ name: true, email: true, company: true, role: true });
    if (!isValid) return;

    setSubmitting(true);
    setServerError(null);

    try {
      await axios.post(`${BACKEND_URL}/leads`, form);
    } catch (err) {
      console.error('Lead capture failed:', err);
      setServerError('Could not save your details — you can still continue.');
    } finally {
      setSubmitting(false);
      localStorage.setItem('wsrg_lead_submitted', 'true');
      onSuccess();
    }
  };

  return (
    <div className="animate-in fade-in slide-in-from-bottom-6 duration-700">
      <section className="glass-card p-10 md:p-16 max-w-xl mx-auto">
        <div className="w-20 h-20 bg-primary/5 rounded-[2.5rem] flex items-center justify-center mx-auto mb-8 text-primary border border-primary/10">
          <UserCircle2 size={36} />
        </div>
        <h3 className="text-2xl font-black text-slate-900 mb-2 text-center">
          Unlock Visual AI
        </h3>
        <p className="text-slate-500 mb-10 text-center max-w-sm mx-auto font-medium text-sm leading-relaxed">
          Enter your details for free access to AI-powered defect analysis and
          cost estimation.
        </p>

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          {/* Name */}
          <div>
            <label className={labelClass}>
              Full Name <span className="text-accent-magenta">*</span>
            </label>
            <input
              type="text"
              value={form.name}
              onChange={set('name')}
              onBlur={blur('name')}
              placeholder="Jane Smith"
              className={inputClass}
            />
            {touched.name && errors.name && (
              <p className="mt-1.5 text-xs text-red-500 font-bold">{errors.name}</p>
            )}
          </div>

          {/* Email */}
          <div>
            <label className={labelClass}>
              Personal Email <span className="text-accent-magenta">*</span>
            </label>
            <input
              type="email"
              value={form.email}
              onChange={set('email')}
              onBlur={blur('email')}
              placeholder="jane@email.com"
              className={inputClass}
            />
            {touched.email && errors.email && (
              <p className="mt-1.5 text-xs text-red-500 font-bold">{errors.email}</p>
            )}
          </div>

          {/* Company */}
          <div>
            <label className={labelClass}>
              Company / Organisation <span className="text-accent-magenta">*</span>
            </label>
            <input
              type="text"
              value={form.company}
              onChange={set('company')}
              onBlur={blur('company')}
              placeholder="Acme Construction"
              className={inputClass}
            />
            {touched.company && errors.company && (
              <p className="mt-1.5 text-xs text-red-500 font-bold">{errors.company}</p>
            )}
          </div>

          {/* Phone */}
          <div>
            <label className={labelClass}>
              Phone{' '}
              <span className="text-slate-300 font-medium normal-case tracking-normal">
                (optional)
              </span>
            </label>
            <input
              type="tel"
              value={form.phone}
              onChange={set('phone')}
              placeholder="0400 000 000"
              className={inputClass}
            />
          </div>

          {/* Role */}
          <div>
            <label className={labelClass}>
              Your Role <span className="text-accent-magenta">*</span>
            </label>
            <select
              value={form.role}
              onChange={set('role')}
              onBlur={blur('role')}
              className={`${inputClass} appearance-none`}
            >
              <option value="">Select your role...</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            {touched.role && errors.role && (
              <p className="mt-1.5 text-xs text-red-500 font-bold">{errors.role}</p>
            )}
          </div>

          {/* Consent */}
          <div className="pt-2">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.consent}
                onChange={set('consent')}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary/20 cursor-pointer"
              />
              <span className="text-xs text-slate-500 font-medium leading-relaxed">
                I agree to receive updates, the WSRG weekly newsletter, and
                commercial communications from WS Remedial Group. You can
                unsubscribe at any time.
              </span>
            </label>
          </div>

          {serverError && (
            <div className="p-4 bg-amber-50 border border-amber-100 rounded-2xl text-amber-700 flex items-center gap-3">
              <AlertCircle size={16} />
              <span className="text-xs font-bold">{serverError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !isValid}
            className="btn-primary w-full py-4 text-base mt-2 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <span className="loading-spinner mr-3"></span>Saving details...
              </>
            ) : (
              'Get Free Access'
            )}
          </button>
        </form>
      </section>
    </div>
  );
}
```

- [ ] **Step 2: Check TypeScript compiles**

Run from the `frontend/` directory:

```
npx tsc --noEmit
```

Expected: no errors. If there are errors, fix them before continuing.

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/LeadGateForm.tsx
git commit -m "feat: add LeadGateForm component with validation and fail-open submit"
```

---

## Task 5: Wire the gate into App.tsx

**Files:**
- Modify: `frontend/src/App.tsx`

- [ ] **Step 1: Add useEffect to the React import**

On line 1 of `App.tsx`, change:

```tsx
import { useState } from 'react'
```

to:

```tsx
import { useState, useEffect } from 'react'
```

- [ ] **Step 2: Import LeadGateForm**

After the existing `import ImageWizard` line (line 4), add:

```tsx
import LeadGateForm from './components/LeadGateForm';
```

- [ ] **Step 3: Add hasSubmittedLead state and localStorage initialisation**

Inside the `App()` function, after the existing `const [activeTab, ...]` state (around line 31), add:

```tsx
const [hasSubmittedLead, setHasSubmittedLead] = useState(false);

useEffect(() => {
  setHasSubmittedLead(localStorage.getItem('wsrg_lead_submitted') === 'true');
}, []);
```

- [ ] **Step 4: Replace the Visual AI tab render**

Find the current Visual AI branch (around line 236):

```tsx
) : (
  <div className="animate-in fade-in slide-in-from-bottom-6 duration-700">
    <ImageWizard />
  </div>
)}
```

Replace the entire `else` branch with:

```tsx
) : (
  hasSubmittedLead
    ? (
      <div className="animate-in fade-in slide-in-from-bottom-6 duration-700">
        <ImageWizard />
      </div>
    )
    : (
      <LeadGateForm onSuccess={() => setHasSubmittedLead(true)} />
    )
)}
```

- [ ] **Step 5: Verify TypeScript**

```
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 6: Smoke test manually**

Start the frontend dev server:

```
npm run dev
```

1. Open the app in a browser.
2. Click the **Visual AI** tab — the lead form should appear.
3. Try submitting with empty fields — inline errors should appear.
4. Fill all required fields, tick consent, submit — the `ImageWizard` should slide in.
5. Refresh the page and click Visual AI again — `ImageWizard` should appear immediately (no form).
6. Open DevTools → Application → Local Storage → confirm `wsrg_lead_submitted = true`.
7. Open `backend/leads.xlsx` in Excel — confirm a row was appended with your details.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/App.tsx
git commit -m "feat: gate Visual AI tab behind one-time lead capture form"
```

---

## Self-Review Checklist

Spec requirements vs tasks:

| Requirement | Task |
|---|---|
| Form fields: name, email, company, phone, role | Task 4 |
| Marketing consent checkbox with exact copy | Task 4 |
| `POST /leads` endpoint | Task 3 |
| Append row to `leads.xlsx` with openpyxl | Task 3 |
| Create file with headers if not exists | Task 3 |
| Fail-open on backend error | Task 4 (finally block always calls onSuccess) |
| localStorage one-time gate | Task 5 |
| Initialise state from localStorage on mount | Task 5 |
| Excel columns: Timestamp, Name, Email, Company, Phone, Role, Consent | Task 3 |
| `leads.xlsx` git-ignored | Task 1 |
| Consent=false returns 400 | Task 2 + Task 3 |
| Missing required field returns 422 (Pydantic) | Task 2 |
