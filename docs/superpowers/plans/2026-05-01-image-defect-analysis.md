# Image-Based Defect Analysis — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a multi-modal image analysis wizard to the WSRG estimating tool that lets estimators upload site photos, answer a hybrid questionnaire, and receive a full cost estimate.

**Architecture:** Two new FastAPI endpoints — `/intake` (Claude Sonnet 4.6, vision) returns findings + questionnaire; `/estimate/visual` (Claude 3 Haiku, text) returns a cost table. The frontend gains a tabbed layout with a 3-step wizard alongside the existing PDF flow.

**Tech Stack:** Python/FastAPI, Pillow (image compression), OpenRouter API, React/TypeScript/Vite, axios

---

## File Map

| Action | Path | Responsibility |
|---|---|---|
| Modify | `backend/requirements.txt` | Add Pillow, pytest |
| Modify | `backend/main.py` | New Pydantic models, image utility, 2 new endpoints |
| Create | `backend/tests/__init__.py` | Empty — marks tests as a package |
| Create | `backend/tests/conftest.py` | Shared TestClient fixture |
| Create | `backend/tests/test_image_utils.py` | Unit tests for compress_image_to_base64 |
| Create | `backend/tests/test_intake.py` | Integration tests for /intake |
| Create | `backend/tests/test_visual_estimate.py` | Integration tests for /estimate/visual |
| Create | `frontend/src/components/ImageWizard.tsx` | Full 3-step wizard component |
| Modify | `frontend/src/App.tsx` | Tab state + tab bar + ImageWizard import |
| Modify | `frontend/src/index.css` | Tabs, form fields, severity badges, finding cards |

---

## Task 1: Backend — Install dependencies and test infrastructure

**Files:**
- Modify: `backend/requirements.txt`
- Create: `backend/tests/__init__.py`
- Create: `backend/tests/conftest.py`

- [ ] **Step 1: Update requirements.txt**

Replace the contents of `backend/requirements.txt` with:

```
fastapi
uvicorn
python-multipart
pypdf
httpx
python-dotenv
Pillow
pytest
```

- [ ] **Step 2: Install updated dependencies**

Run from the `backend/` directory:
```
pip install -r requirements.txt
```

Expected: All packages install without error. Verify Pillow with `python -c "from PIL import Image; print('ok')"`.

- [ ] **Step 3: Create test package marker**

Create `backend/tests/__init__.py` as an empty file.

- [ ] **Step 4: Create conftest.py**

Create `backend/tests/conftest.py`:

```python
import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import pytest
from fastapi.testclient import TestClient
from main import app

@pytest.fixture
def client():
    return TestClient(app)
```

- [ ] **Step 5: Verify test infrastructure**

Run from `backend/`:
```
pytest tests/ -v
```
Expected: `no tests ran` with exit code 5 (or 0) — no errors, infrastructure works.

- [ ] **Step 6: Commit**

```
git add backend/requirements.txt backend/tests/__init__.py backend/tests/conftest.py
git commit -m "chore: add Pillow and pytest test infrastructure"
```

---

## Task 2: Backend — Add Pydantic models and image compression utility

**Files:**
- Modify: `backend/main.py` (add after existing models, around line 46)
- Create: `backend/tests/test_image_utils.py`

- [ ] **Step 1: Write failing tests for image compression**

Create `backend/tests/test_image_utils.py`:

```python
import io
import base64
import pytest
from PIL import Image
from main import compress_image_to_base64


def make_jpeg_bytes(width=100, height=100):
    img = Image.new("RGB", (width, height), color=(200, 100, 50))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


def make_png_rgba_bytes(width=100, height=100):
    img = Image.new("RGBA", (width, height), color=(200, 100, 50, 128))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_compress_returns_valid_base64():
    result = compress_image_to_base64(make_jpeg_bytes())
    decoded = base64.b64decode(result)
    assert len(decoded) > 0


def test_compress_resizes_large_image():
    large_bytes = make_jpeg_bytes(width=2000, height=1500)
    result = compress_image_to_base64(large_bytes)
    decoded = base64.b64decode(result)
    img = Image.open(io.BytesIO(decoded))
    assert max(img.width, img.height) <= 1024


def test_compress_keeps_small_image_dimensions():
    small_bytes = make_jpeg_bytes(width=200, height=150)
    result = compress_image_to_base64(small_bytes)
    decoded = base64.b64decode(result)
    img = Image.open(io.BytesIO(decoded))
    assert img.width == 200
    assert img.height == 150


def test_compress_converts_rgba_to_rgb():
    rgba_bytes = make_png_rgba_bytes()
    result = compress_image_to_base64(rgba_bytes)
    decoded = base64.b64decode(result)
    img = Image.open(io.BytesIO(decoded))
    assert img.mode == "RGB"
```

- [ ] **Step 2: Run tests to confirm they fail**

```
pytest tests/test_image_utils.py -v
```
Expected: `ImportError` — `compress_image_to_base64` not defined yet.

- [ ] **Step 3: Add imports and Pydantic models to main.py**

Update the imports at the top of `backend/main.py`. Make two changes:

Replace:
```python
from fastapi import FastAPI, UploadFile, File, HTTPException, Request
```
With:
```python
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Request
```

Replace:
```python
from typing import List, Optional
```
With:
```python
import base64
from typing import Dict, List, Optional
from PIL import Image
```

Then add the following models after the existing `EstimateResponse` model (after line 47):

```python
class VisualFinding(BaseModel):
    defect: str
    taxonomy_match: str
    severity: str  # "Low" | "Medium" | "High" | "Critical"
    location: str
    estimated_qty: Optional[str] = None
    notes: Optional[str] = None


class QuestionnaireItem(BaseModel):
    id: str
    question: str
    type: str  # "text" | "number" | "select"
    options: Optional[List[str]] = None


class IntakeResponse(BaseModel):
    findings: List[VisualFinding]
    pdf_scope_summary: Optional[str] = None
    questionnaire: List[QuestionnaireItem]


class VisualEstimateRequest(BaseModel):
    building_type: str
    user_question: str
    findings: List[VisualFinding]
    pdf_scope_summary: Optional[str] = None
    questionnaire_answers: Dict[str, str]
```

- [ ] **Step 4: Add compress_image_to_base64 utility to main.py**

Add after `load_grounding_data()` (after line 69):

```python
def compress_image_to_base64(image_bytes: bytes) -> str:
    img = Image.open(io.BytesIO(image_bytes))
    if img.mode in ("RGBA", "P", "LA"):
        img = img.convert("RGB")
    max_dim = 1024
    if max(img.width, img.height) > max_dim:
        ratio = max_dim / max(img.width, img.height)
        img = img.resize(
            (int(img.width * ratio), int(img.height * ratio)),
            Image.LANCZOS,
        )
    buffer = io.BytesIO()
    img.save(buffer, format="JPEG", quality=85)
    return base64.b64encode(buffer.getvalue()).decode("utf-8")
```

- [ ] **Step 5: Run tests to confirm they pass**

```
pytest tests/test_image_utils.py -v
```
Expected: 4 tests PASSED.

- [ ] **Step 6: Commit**

```
git add backend/main.py backend/tests/test_image_utils.py
git commit -m "feat: add Pydantic models and image compression utility"
```

---

## Task 3: Backend — Implement /intake endpoint

**Files:**
- Modify: `backend/main.py` (add endpoint and demo helper)
- Create: `backend/tests/test_intake.py`

- [ ] **Step 1: Write failing tests for /intake**

Create `backend/tests/test_intake.py`:

```python
import io
import pytest
from PIL import Image
from fastapi.testclient import TestClient


def make_jpeg_bytes(width=100, height=100):
    img = Image.new("RGB", (width, height), color=(200, 100, 50))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


def test_intake_rejects_unsupported_image_type(client):
    response = client.post(
        "/intake",
        data={"building_type": "Commercial Buildings", "user_question": "test"},
        files=[("images", ("photo.gif", b"GIF89a", "image/gif"))],
    )
    assert response.status_code == 400
    assert "unsupported type" in response.json()["detail"]


def test_intake_rejects_image_over_size_limit(client, monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    oversized = b"x" * (10 * 1024 * 1024 + 1)
    response = client.post(
        "/intake",
        data={"building_type": "Commercial Buildings", "user_question": "test"},
        files=[("images", ("photo.jpg", oversized, "image/jpeg"))],
    )
    assert response.status_code == 413


def test_intake_demo_mode_returns_valid_response(client, monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    jpeg = make_jpeg_bytes()
    response = client.post(
        "/intake",
        data={"building_type": "Commercial Buildings", "user_question": "Check the facade"},
        files=[("images", ("photo.jpg", jpeg, "image/jpeg"))],
    )
    assert response.status_code == 200
    data = response.json()
    assert "findings" in data
    assert "questionnaire" in data
    assert len(data["questionnaire"]) >= 6
    core_ids = {q["id"] for q in data["questionnaire"]}
    assert "q_building_age" in core_ids
    assert "q_storeys" in core_ids
    assert "q_affected_area" in core_ids


def test_intake_demo_findings_have_required_fields(client, monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    jpeg = make_jpeg_bytes()
    response = client.post(
        "/intake",
        data={"building_type": "Residential & Strata", "user_question": "General inspection"},
        files=[("images", ("photo.jpg", jpeg, "image/jpeg"))],
    )
    data = response.json()
    assert len(data["findings"]) > 0
    for finding in data["findings"]:
        assert "defect" in finding
        assert "taxonomy_match" in finding
        assert finding["severity"] in ("Low", "Medium", "High", "Critical")
        assert "location" in finding
```

- [ ] **Step 2: Run tests to confirm they fail**

```
pytest tests/test_intake.py -v
```
Expected: 404 errors — endpoint doesn't exist yet.

- [ ] **Step 3: Add _demo_intake_response helper to main.py**

Add after `compress_image_to_base64` (before the `@app.get("/")` route):

```python
def _demo_intake_response() -> IntakeResponse:
    return IntakeResponse(
        findings=[
            VisualFinding(
                defect="Concrete spalling with exposed reinforcement",
                taxonomy_match="Concrete Cancer Repair (Spall Repair)",
                severity="High",
                location="Eastern facade, levels 2–4",
                estimated_qty="~25 sqm",
                notes="Active corrosion visible on exposed rebar",
            ),
            VisualFinding(
                defect="Horizontal crack at construction joint",
                taxonomy_match="Structural Crack Repair — Epoxy Injection",
                severity="Medium",
                location="Ground level car park wall",
                estimated_qty="~8 lm",
                notes="Non-active, historical movement",
            ),
            VisualFinding(
                defect="Delaminating waterproofing membrane",
                taxonomy_match="Remedial Waterproofing",
                severity="Medium",
                location="Roof deck, north section",
                estimated_qty="~40 sqm",
                notes="Bubbling and lifting observed",
            ),
        ],
        pdf_scope_summary=None,
        questionnaire=[
            QuestionnaireItem(id="q_building_age", question="How old is the building (approximate years)?", type="number"),
            QuestionnaireItem(id="q_storeys", question="How many storeys does the building have?", type="number"),
            QuestionnaireItem(id="q_affected_area", question="What is the approximate total affected area (sqm)?", type="number"),
            QuestionnaireItem(
                id="q_access",
                question="What type of access is available for repairs?",
                type="select",
                options=["EWP (Cherry Picker)", "Scaffold", "Rope Access", "Internal Access Only", "Unknown"],
            ),
            QuestionnaireItem(
                id="q_prev_repairs",
                question="Has previous repair work been attempted in these areas?",
                type="select",
                options=["Yes", "No", "Unknown"],
            ),
            QuestionnaireItem(
                id="q_urgency",
                question="Is any area posing an immediate safety risk requiring urgent attention?",
                type="select",
                options=["Yes — immediate hazard", "Yes — within 3 months", "No — planned maintenance"],
            ),
        ],
    )
```

- [ ] **Step 4: Add /intake endpoint to main.py**

Add after `_demo_intake_response` and before the existing `@app.post("/estimate")`:

```python
@app.post("/intake", response_model=IntakeResponse)
async def intake(
    images: List[UploadFile] = File(...),
    building_type: str = Form(...),
    user_question: str = Form(...),
    pdf: Optional[UploadFile] = File(None),
):
    ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp"}

    if len(images) > 5:
        raise HTTPException(status_code=400, detail="Maximum 5 images allowed.")

    image_b64_list = []
    for img_file in images:
        if img_file.content_type not in ALLOWED_TYPES:
            raise HTTPException(
                status_code=400,
                detail=f"{img_file.filename} has an unsupported type. Use JPG, PNG, or WEBP.",
            )
        img_bytes = await img_file.read()
        if len(img_bytes) > MAX_FILE_SIZE:
            raise HTTPException(
                status_code=413,
                detail=f"{img_file.filename} exceeds the 10MB limit.",
            )
        try:
            b64 = compress_image_to_base64(img_bytes)
            image_b64_list.append(b64)
        except Exception:
            raise HTTPException(
                status_code=400,
                detail=f"Could not process {img_file.filename}. Please re-export and try again.",
            )

    pdf_scope_summary = None
    if pdf is not None:
        pdf_bytes = await pdf.read()
        if len(pdf_bytes) > MAX_FILE_SIZE:
            raise HTTPException(status_code=413, detail="PDF file exceeds the 10MB limit.")
        try:
            pdf_reader = PdfReader(io.BytesIO(pdf_bytes))
            pdf_text = "".join(page.extract_text() or "" for page in pdf_reader.pages)
            if not pdf_text.strip():
                raise HTTPException(
                    status_code=400,
                    detail="PDF appears to be scanned. Text extraction failed — upload images only or use an OCR'd PDF.",
                )
            pdf_scope_summary = pdf_text[:3000]
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(status_code=400, detail="Could not read the PDF file.")

    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        logger.warning("No OPENROUTER_API_KEY found. Returning mock intake data.")
        return _demo_intake_response()

    _, taxonomy = load_grounding_data()

    system_prompt = (
        "You are a senior remedial building inspector for WS Remedial Group (WSRG), a Sydney-based remedial building contractor. "
        "Analyze the provided site photos and identify all visible building defects. "
        "Map each defect to WSRG's standard taxonomy of services. "
        "Generate a questionnaire to gather additional context for accurate cost estimation.\n\n"
        "## WSRG Taxonomy of Services\n"
        f"{json.dumps(taxonomy, indent=2)}\n\n"
        "## Instructions\n"
        "1. Identify every visible defect. Do not skip items.\n"
        "2. Map each defect precisely to a taxonomy entry.\n"
        "3. Estimate severity as Low, Medium, High, or Critical.\n"
        "4. Estimate quantities where visible (e.g. '~15 sqm'). Mark 'Unknown' if not determinable.\n"
        "5. The questionnaire MUST start with these exact 3 fixed items in this exact order:\n"
        '   {"id": "q_building_age", "question": "How old is the building (approximate years)?", "type": "number", "options": null}\n'
        '   {"id": "q_storeys", "question": "How many storeys does the building have?", "type": "number", "options": null}\n'
        '   {"id": "q_affected_area", "question": "What is the approximate total affected area (sqm)?", "type": "number", "options": null}\n'
        "6. After those 3, add 3–5 targeted follow-up questions based specifically on your findings. Cap total questionnaire at 8 items.\n"
        "7. Return ONLY valid JSON. No markdown, no preamble."
    )

    pdf_context = (
        f"\n\nSCOPE OF WORK DOCUMENT (cross-reference with visual findings):\n{pdf_scope_summary}"
        if pdf_scope_summary
        else ""
    )

    user_text = (
        f"Building Type: {building_type}\n"
        f"Estimator Notes: {user_question}"
        f"{pdf_context}\n\n"
        "Analyse the site photos and return JSON matching this structure exactly:\n"
        '{"findings": [{"defect": "", "taxonomy_match": "", "severity": "", "location": "", "estimated_qty": null, "notes": null}], '
        '"pdf_scope_summary": null, '
        '"questionnaire": [{"id": "", "question": "", "type": "", "options": null}]}'
    )

    user_content: List[dict] = [
        {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}"}}
        for b64 in image_b64_list
    ]
    user_content.append({"type": "text", "text": user_text})

    try:
        async with httpx.AsyncClient() as client:
            response = await client.post(
                "https://openrouter.ai/api/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": "anthropic/claude-sonnet-4-6",
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_content},
                    ],
                    "response_format": {"type": "json_object"},
                },
                timeout=90.0,
            )
    except httpx.TimeoutException:
        raise HTTPException(
            status_code=504,
            detail="Analysis timed out. Try uploading fewer or smaller images.",
        )

    if response.status_code == 429:
        raise HTTPException(status_code=502, detail="Service is busy. Please wait 30 seconds and try again.")
    if response.status_code >= 500:
        raise HTTPException(status_code=502, detail="AI service is temporarily unavailable.")
    if response.status_code != 200:
        logger.error(f"LLM API error: {response.status_code} - {response.text}")
        raise HTTPException(status_code=502, detail="AI service is temporarily unavailable.")

    raw_content = response.json()["choices"][0]["message"]["content"]
    clean_content = clean_json_content(raw_content)

    try:
        data = json.loads(clean_content)
        return IntakeResponse(**data)
    except (json.JSONDecodeError, ValueError) as e:
        logger.error(f"Failed to parse intake JSON: {e}. Raw: {raw_content}")
        raise HTTPException(
            status_code=500,
            detail="Analysis failed to return structured data. Try again or reduce the number of images.",
        )
```

- [ ] **Step 5: Run tests to confirm they pass**

```
pytest tests/test_intake.py -v
```
Expected: 4 tests PASSED.

- [ ] **Step 6: Commit**

```
git add backend/main.py backend/tests/test_intake.py
git commit -m "feat: add /intake endpoint with vision analysis and demo fallback"
```

---

## Task 4: Backend — Implement /estimate/visual endpoint

**Files:**
- Modify: `backend/main.py` (add endpoint after /intake)
- Create: `backend/tests/test_visual_estimate.py`

- [ ] **Step 1: Write failing tests for /estimate/visual**

Create `backend/tests/test_visual_estimate.py`:

```python
import pytest
from fastapi.testclient import TestClient

DEMO_REQUEST = {
    "building_type": "Commercial Buildings",
    "user_question": "Focus on structural integrity",
    "findings": [
        {
            "defect": "Concrete spalling",
            "taxonomy_match": "Concrete Cancer Repair (Spall Repair)",
            "severity": "High",
            "location": "Eastern facade",
            "estimated_qty": "~25 sqm",
            "notes": "Active corrosion",
        }
    ],
    "pdf_scope_summary": None,
    "questionnaire_answers": {
        "q_building_age": "35",
        "q_storeys": "8",
        "q_affected_area": "50",
    },
}


def test_visual_estimate_demo_returns_estimate(client, monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    response = client.post("/estimate/visual", json=DEMO_REQUEST)
    assert response.status_code == 200
    data = response.json()
    assert "project_name" in data
    assert "items" in data
    assert len(data["items"]) > 0
    assert data["total_estimate"] > 0


def test_visual_estimate_total_matches_items(client, monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    response = client.post("/estimate/visual", json=DEMO_REQUEST)
    data = response.json()
    calculated = sum(item["total_price"] for item in data["items"])
    assert abs(calculated - data["total_estimate"]) < 0.01


def test_visual_estimate_empty_answers_accepted(client, monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    request = {**DEMO_REQUEST, "questionnaire_answers": {}}
    response = client.post("/estimate/visual", json=request)
    assert response.status_code == 200


def test_visual_estimate_no_findings_accepted(client, monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    request = {**DEMO_REQUEST, "findings": []}
    response = client.post("/estimate/visual", json=request)
    assert response.status_code == 200


def test_visual_estimate_with_pdf_summary(client, monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    request = {**DEMO_REQUEST, "pdf_scope_summary": "Repair spalled concrete on eastern facade, 25sqm."}
    response = client.post("/estimate/visual", json=request)
    assert response.status_code == 200
```

- [ ] **Step 2: Run tests to confirm they fail**

```
pytest tests/test_visual_estimate.py -v
```
Expected: 404 errors — endpoint doesn't exist yet.

- [ ] **Step 3: Add /estimate/visual endpoint to main.py**

Add after the `/intake` endpoint and before the existing `/estimate` endpoint:

```python
@app.post("/estimate/visual", response_model=EstimateResponse)
async def visual_estimate(request: VisualEstimateRequest):
    rates, taxonomy = load_grounding_data()
    api_key = os.getenv("OPENROUTER_API_KEY")

    if not api_key:
        logger.warning("No OPENROUTER_API_KEY found. Returning mock visual estimate.")
        return EstimateResponse(
            project_name=f"Visual Estimate — {request.building_type} (Demo Mode)",
            scope_summary="AI-generated estimate based on visual site inspection findings.",
            items=[
                EstimateItem(item="Concrete Cancer Repair (Spall Repair)", quantity="25", unit="sqm", unit_price=365.0, total_price=9125.0, notes="Based on visual evidence — High severity"),
                EstimateItem(item="Structural Crack Repair — Epoxy Injection", quantity="8", unit="lm", unit_price=120.0, total_price=960.0, notes="Medium severity"),
                EstimateItem(item="Remedial Waterproofing", quantity="40", unit="sqm", unit_price=70.0, total_price=2800.0, notes="Membrane delamination"),
                EstimateItem(item="Mobilisation & Site Setup", quantity="1", unit="lump sum", unit_price=3500.0, total_price=3500.0, notes=None),
            ],
            total_estimate=16385.0,
        )

    findings_text = (
        "\n".join([
            f"- {f.defect} | Taxonomy: {f.taxonomy_match} | Severity: {f.severity} "
            f"| Location: {f.location} | Est. Qty: {f.estimated_qty or 'Unknown'} | Notes: {f.notes or 'N/A'}"
            for f in request.findings
        ])
        if request.findings
        else "No specific defects identified visually."
    )

    answers_text = (
        "\n".join([
            f"- {k}: {v if v else 'Not provided'}"
            for k, v in request.questionnaire_answers.items()
        ])
        or "No answers provided."
    )

    system_prompt = (
        "You are the AI estimating assistant for WS Remedial Group (WSRG), a Sydney-based remedial building contractor. "
        "Produce a preliminary cost estimate from a visual site inspection report and questionnaire answers.\n\n"
        "## WSRG Trade Categories & Indicative Rate Ranges\n"
        f"{json.dumps(rates, indent=2)}\n\n"
        "## WSRG Taxonomy of Services\n"
        f"{json.dumps(taxonomy, indent=2)}\n\n"
        "## Rules\n"
        "1. Use the visual findings as the primary source of scope.\n"
        "2. If a PDF scope summary is also provided, cross-reference it — the written scope takes precedence for quantities where explicit.\n"
        "3. Use questionnaire answers to refine quantities and rates.\n"
        "4. If an answer is 'Not provided', note increased uncertainty in that item's notes field.\n"
        "5. If a quantity is not determinable, estimate it and mark notes as 'QTY ESTIMATED'.\n"
        "6. Always include a Mobilisation & Site Setup line item.\n"
        "7. total_estimate MUST equal the sum of all item total_price values.\n"
        "8. unit_price and total_price must be numbers, not strings.\n"
        "9. Return ONLY valid JSON. No markdown, no preamble."
    )

    pdf_section = (
        f"\nSCOPE OF WORK DOCUMENT SUMMARY:\n{request.pdf_scope_summary}\n"
        if request.pdf_scope_summary
        else ""
    )

    user_prompt = (
        f"Building Type: {request.building_type}\n"
        f"Estimator Notes: {request.user_question}\n\n"
        f"VISUAL FINDINGS FROM SITE INSPECTION:\n{findings_text}\n\n"
        f"QUESTIONNAIRE ANSWERS:\n{answers_text}"
        f"{pdf_section}\n\n"
        "Return ONLY a JSON object matching this structure: "
        '{"project_name": "", "scope_summary": "", "items": [{"item": "", "quantity": "", "unit": "", "unit_price": 0.0, "total_price": 0.0, "notes": ""}], "total_estimate": 0.0}'
    )

    try:
        async with httpx.AsyncClient() as client:
            response = await client.post(
                "https://openrouter.ai/api/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": "anthropic/claude-3-haiku",
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                    "response_format": {"type": "json_object"},
                },
                timeout=90.0,
            )
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="Estimate generation timed out. Please try again.")

    if response.status_code == 429:
        raise HTTPException(status_code=502, detail="Service is busy. Please wait 30 seconds and try again.")
    if response.status_code >= 500:
        raise HTTPException(status_code=502, detail="AI service is temporarily unavailable.")
    if response.status_code != 200:
        logger.error(f"LLM API error: {response.status_code} - {response.text}")
        raise HTTPException(status_code=502, detail="AI service is temporarily unavailable.")

    raw_content = response.json()["choices"][0]["message"]["content"]
    clean_content = clean_json_content(raw_content)

    try:
        estimate_data = json.loads(clean_content)
        return EstimateResponse(**estimate_data)
    except (json.JSONDecodeError, ValueError) as e:
        logger.error(f"Failed to parse visual estimate JSON: {e}. Raw: {raw_content}")
        raise HTTPException(
            status_code=500,
            detail="Estimate generation failed. Please go back and try again.",
        )
```

- [ ] **Step 4: Run all backend tests**

```
pytest tests/ -v
```
Expected: All tests PASS (image utils + intake + visual estimate).

- [ ] **Step 5: Commit**

```
git add backend/main.py backend/tests/test_visual_estimate.py
git commit -m "feat: add /estimate/visual endpoint for image-based cost estimation"
```

---

## Task 5: Frontend — Create ImageWizard component

**Files:**
- Create: `frontend/src/components/ImageWizard.tsx`

- [ ] **Step 1: Create the components directory and ImageWizard.tsx**

Create `frontend/src/components/ImageWizard.tsx` with the complete component:

```tsx
import { useState } from 'react';
import axios from 'axios';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8000';

const BUILDING_TYPES = [
  'Civil Infrastructure',
  'Industrial Facilities',
  'Commercial Buildings',
  'Residential & Strata',
];

const SEVERITY_CLASSES: Record<string, string> = {
  Low: 'badge-low',
  Medium: 'badge-medium',
  High: 'badge-high',
  Critical: 'badge-critical',
};

type WizardStep = 'upload' | 'analyzing' | 'questionnaire' | 'estimating' | 'results';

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

interface EstimateItem {
  item: string;
  quantity: string;
  unit: string;
  unit_price: number;
  total_price: number;
  notes?: string;
}

interface EstimateResponse {
  project_name: string;
  scope_summary: string;
  items: EstimateItem[];
  total_estimate: number;
}

export default function ImageWizard() {
  const [step, setStep] = useState<WizardStep>('upload');
  const [buildingType, setBuildingType] = useState('');
  const [userQuestion, setUserQuestion] = useState('');
  const [images, setImages] = useState<File[]>([]);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [intakeResult, setIntakeResult] = useState<IntakeResponse | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<EstimateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejectedFiles, setRejectedFiles] = useState<string[]>([]);

  const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const files = Array.from(e.target.files);
    const rejected: string[] = [];
    const valid: File[] = [];

    for (const f of files) {
      if (!ALLOWED_IMAGE_TYPES.includes(f.type)) {
        rejected.push(`${f.name} (unsupported type)`);
      } else if (f.size > MAX_IMAGE_SIZE) {
        rejected.push(`${f.name} (exceeds 10MB)`);
      } else {
        valid.push(f);
      }
    }

    const trimmed = valid.slice(0, 5);
    valid.slice(5).forEach(f => rejected.push(`${f.name} (limit is 5 images)`));

    setImages(trimmed);
    setRejectedFiles(rejected);
  };

  const analyseImages = async () => {
    setError(null);
    setStep('analyzing');

    const formData = new FormData();
    images.forEach(img => formData.append('images', img));
    formData.append('building_type', buildingType);
    formData.append('user_question', userQuestion);
    if (pdfFile) formData.append('pdf', pdfFile);

    try {
      const res = await axios.post<IntakeResponse>(`${BACKEND_URL}/intake`, formData);
      setIntakeResult(res.data);
      setStep('questionnaire');
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Analysis failed. Please try again.');
      setStep('upload');
    }
  };

  const generateEstimate = async () => {
    if (!intakeResult) return;
    setError(null);
    setStep('estimating');

    try {
      const res = await axios.post<EstimateResponse>(`${BACKEND_URL}/estimate/visual`, {
        building_type: buildingType,
        user_question: userQuestion,
        findings: intakeResult.findings,
        pdf_scope_summary: intakeResult.pdf_scope_summary,
        questionnaire_answers: answers,
      });
      setResult(res.data);
      setStep('results');
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Estimate generation failed. Please go back and try again.');
      setStep('questionnaire');
    }
  };

  const downloadCSV = () => {
    if (!result) return;
    const headers = ['Item', 'Quantity', 'Unit', 'Unit Price (AUD)', 'Total Price (AUD)', 'Notes'];
    const rows = result.items.map(item => [
      `"${item.item.replace(/"/g, '""')}"`,
      `"${item.quantity}"`,
      `"${item.unit}"`,
      item.unit_price,
      item.total_price,
      `"${(item.notes || '').replace(/"/g, '""')}"`,
    ]);
    const csvContent = [
      headers.join(','),
      ...rows.map(r => r.join(',')),
      ['', '', '', 'Total Estimate', result.total_estimate, ''].join(','),
    ].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `WSRG_Visual_Estimate_${result.project_name.replace(/\s+/g, '_')}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const resetWizard = () => {
    setStep('upload');
    setResult(null);
    setIntakeResult(null);
    setAnswers({});
    setError(null);
    setImages([]);
    setPdfFile(null);
    setRejectedFiles([]);
  };

  // ── Step 1 & analyzing ──────────────────────────────────────────────────────
  if (step === 'upload' || step === 'analyzing') {
    return (
      <section className="upload-section">
        {error && (
          <div className="error-banner">
            {error}
            <button onClick={() => setError(null)}>×</button>
          </div>
        )}

        <div className="form-field">
          <label>Building Type *</label>
          <select value={buildingType} onChange={e => setBuildingType(e.target.value)}>
            <option value="">Select building type...</option>
            {BUILDING_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>

        <div className="form-field">
          <label>Your Question / Notes</label>
          <textarea
            value={userQuestion}
            onChange={e => setUserQuestion(e.target.value)}
            placeholder="e.g. Focus on the basement car park columns and the eastern facade..."
            rows={3}
          />
        </div>

        <div className="form-field">
          <label>Site Photos * (1–5 images, JPG/PNG/WEBP, max 10MB each)</label>
          <input
            type="file"
            accept=".jpg,.jpeg,.png,.webp"
            multiple
            onChange={handleImageChange}
          />
          {images.length > 0 && (
            <p className="file-list">{images.length} image(s) selected: {images.map(f => f.name).join(', ')}</p>
          )}
          {rejectedFiles.length > 0 && (
            <p className="warning-message">Rejected: {rejectedFiles.join(' | ')}</p>
          )}
        </div>

        <div className="form-field">
          <label>Scope of Work PDF (optional — for combined analysis)</label>
          <input
            type="file"
            accept=".pdf"
            onChange={e => setPdfFile(e.target.files?.[0] || null)}
          />
          {pdfFile && <p className="file-list">{pdfFile.name}</p>}
        </div>

        <button
          className="upload-btn"
          onClick={analyseImages}
          disabled={!buildingType || images.length === 0 || step === 'analyzing'}
        >
          {step === 'analyzing'
            ? <><span className="loading-spinner"></span>Analysing site photos...</>
            : 'Analyse Site'}
        </button>
      </section>
    );
  }

  // ── Step 2 & estimating ─────────────────────────────────────────────────────
  if (step === 'questionnaire' || step === 'estimating') {
    const findingCount = intakeResult?.findings.length ?? 0;
    const taxonomyCount = new Set(intakeResult?.findings.map(f => f.taxonomy_match)).size;

    return (
      <section className="questionnaire-section">
        {error && (
          <div className="error-banner">
            {error}
            <button onClick={() => setError(null)}>×</button>
          </div>
        )}

        <div className="findings-summary">
          {findingCount > 0 ? (
            <p>
              <strong>{findingCount} defect{findingCount !== 1 ? 's' : ''}</strong> identified
              across <strong>{taxonomyCount} taxonomy category{taxonomyCount !== 1 ? 'ies' : 'y'}</strong>.
            </p>
          ) : (
            <p className="info-notice">
              No defects were visually identified. Your answers will still generate an estimate based on building type and context.
            </p>
          )}
        </div>

        <h3>Site Questionnaire</h3>
        {intakeResult?.questionnaire.map(q => (
          <div key={q.id} className="form-field">
            <label>{q.question}</label>
            {q.type === 'select' && q.options ? (
              <select
                value={answers[q.id] || ''}
                onChange={e => setAnswers(a => ({ ...a, [q.id]: e.target.value }))}
              >
                <option value="">Select...</option>
                {q.options.map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : (
              <input
                type={q.type === 'number' ? 'number' : 'text'}
                value={answers[q.id] || ''}
                onChange={e => setAnswers(a => ({ ...a, [q.id]: e.target.value }))}
              />
            )}
          </div>
        ))}

        <button
          className="upload-btn"
          onClick={generateEstimate}
          disabled={step === 'estimating'}
        >
          {step === 'estimating'
            ? <><span className="loading-spinner"></span>Generating estimate...</>
            : 'Generate Estimate'}
        </button>

        <button className="back-btn" onClick={() => { setStep('upload'); setError(null); }}>
          ← Back
        </button>
      </section>
    );
  }

  // ── Step 3: Results ─────────────────────────────────────────────────────────
  if (step === 'results' && result && intakeResult) {
    return (
      <section className="result-section">
        {intakeResult.findings.length > 0 && (
          <div className="findings-cards">
            <h3>Visual Inspection Findings</h3>
            {intakeResult.findings.map((f, i) => (
              <div key={i} className="finding-card">
                <div className="finding-header">
                  <strong>{f.defect}</strong>
                  <span className={`severity-badge ${SEVERITY_CLASSES[f.severity] ?? ''}`}>
                    {f.severity}
                  </span>
                </div>
                <p className="taxonomy-match">{f.taxonomy_match}</p>
                <p className="finding-meta">
                  <span>Location: {f.location}</span>
                  {f.estimated_qty && <span> · Est. qty: {f.estimated_qty}</span>}
                </p>
                {f.notes && <div className="item-notes">{f.notes}</div>}
              </div>
            ))}
          </div>
        )}

        <div className="project-header">
          <div className="project-info">
            <h2>{result.project_name}</h2>
            <p><strong>Summary:</strong> {result.scope_summary}</p>
          </div>
          <button className="download-btn" onClick={downloadCSV}>Download CSV</button>
        </div>

        <table>
          <thead>
            <tr>
              <th>Item</th><th>Qty</th><th>Unit</th><th>Rate (AUD)</th><th>Total</th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((item, i) => (
              <tr key={i}>
                <td>
                  <strong>{item.item}</strong>
                  {item.notes && <div className="item-notes">{item.notes}</div>}
                </td>
                <td>{item.quantity}</td>
                <td>{item.unit}</td>
                <td>${item.unit_price.toLocaleString()}</td>
                <td>${item.total_price.toLocaleString()}</td>
              </tr>
            ))}
            <tr className="total-row">
              <td colSpan={4} style={{ textAlign: 'right' }}>Total Estimated Cost (Excl. GST):</td>
              <td>${result.total_estimate.toLocaleString()}</td>
            </tr>
          </tbody>
        </table>

        <p className="disclaimer">
          * This is an AI-generated visual estimate grounded in WSRG's rate book. Based on site photos
          and questionnaire responses. For internal evaluation only.
        </p>

        <button className="back-btn" onClick={resetWizard}>← New Analysis</button>
      </section>
    );
  }

  return null;
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run from `frontend/`:
```
npm run build
```
Expected: Build succeeds with no TypeScript errors.

- [ ] **Step 3: Commit**

```
git add frontend/src/components/ImageWizard.tsx
git commit -m "feat: add ImageWizard component with 3-step wizard flow"
```

---

## Task 6: Frontend — Add tab structure to App.tsx

**Files:**
- Modify: `frontend/src/App.tsx`

- [ ] **Step 1: Add ImageWizard import and tab state**

Add the import at the top of `frontend/src/App.tsx` (after the existing imports):

```tsx
import ImageWizard from './components/ImageWizard';
```

Add tab state inside the `App()` function, after the existing state declarations:

```tsx
const [activeTab, setActiveTab] = useState<'pdf' | 'image'>('pdf');
```

- [ ] **Step 2: Wrap the existing JSX in a tab layout**

Replace the existing `return (...)` in `App.tsx` with:

```tsx
return (
  <div className="container">
    <header>
      <h1>WS Remedial Group — AI Estimating Assistant</h1>
    </header>

    <div className="tab-bar">
      <button
        className={`tab ${activeTab === 'pdf' ? 'tab-active' : ''}`}
        onClick={() => setActiveTab('pdf')}
      >
        PDF Scope
      </button>
      <button
        className={`tab ${activeTab === 'image' ? 'tab-active' : ''}`}
        onClick={() => setActiveTab('image')}
      >
        Image Analysis
      </button>
    </div>

    {activeTab === 'pdf' ? (
      <>
        <section className="upload-section">
          <h3>Upload Scope of Work (PDF)</h3>
          <p style={{fontSize: '0.9em', color: '#666', marginBottom: '15px'}}>
            Max file size: 10MB. AI will apply WSRG trade rates and taxonomy.
          </p>
          <input type="file" accept=".pdf" onChange={handleFileChange} />
          <br />
          <button
            className="upload-btn"
            onClick={processFile}
            disabled={!file || loading}
          >
            {loading ? <><span className="loading-spinner"></span>Processing...</> : 'Generate Preliminary Estimate'}
          </button>
          {error && <p className="error-message">{error}</p>}
        </section>

        {result && (
          <section className="result-section">
            <div className="project-header">
              <div className="project-info">
                <h2>{result.project_name}</h2>
                <p><strong>Summary:</strong> {result.scope_summary}</p>
              </div>
              <button className="download-btn" onClick={downloadCSV}>
                Download CSV
              </button>
            </div>

            <table>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Qty</th>
                  <th>Unit</th>
                  <th>Rate (AUD)</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((item, index) => (
                  <tr key={index}>
                    <td>
                      <strong>{item.item}</strong>
                      {item.notes && <div className="item-notes">{item.notes}</div>}
                    </td>
                    <td>{item.quantity}</td>
                    <td>{item.unit}</td>
                    <td>${item.unit_price.toLocaleString()}</td>
                    <td>${item.total_price.toLocaleString()}</td>
                  </tr>
                ))}
                <tr className="total-row">
                  <td colSpan={4} style={{textAlign: 'right'}}>Total Estimated Cost (Excl. GST):</td>
                  <td>${result.total_estimate.toLocaleString()}</td>
                </tr>
              </tbody>
            </table>
            <p className="disclaimer">
              * This is an AI-generated preliminary estimate grounded in WSRG's rate book. For internal evaluation only.
            </p>
          </section>
        )}
      </>
    ) : (
      <ImageWizard />
    )}
  </div>
);
```

- [ ] **Step 3: Verify TypeScript compiles**

```
npm run build
```
Expected: Build succeeds.

- [ ] **Step 4: Commit**

```
git add frontend/src/App.tsx
git commit -m "feat: add tab navigation and wire ImageWizard into App"
```

---

## Task 7: Frontend — CSS for new components

**Files:**
- Modify: `frontend/src/index.css`

- [ ] **Step 1: Add all new styles to the end of index.css**

Append to `frontend/src/index.css`:

```css
/* ── Tabs ─────────────────────────────────────────────────────────────────── */
.tab-bar {
  display: flex;
  border-bottom: 2px solid #e0e0e0;
  margin-bottom: 24px;
}

.tab {
  padding: 10px 28px;
  background: none;
  border: none;
  border-bottom: 3px solid transparent;
  cursor: pointer;
  font-size: 1rem;
  font-weight: 500;
  color: #666;
  margin-bottom: -2px;
  transition: color 0.2s, border-color 0.2s;
}

.tab:hover {
  color: #003087;
}

.tab-active {
  color: #003087;
  border-bottom-color: #003087;
}

/* ── Form fields ──────────────────────────────────────────────────────────── */
.form-field {
  margin-bottom: 18px;
}

.form-field label {
  display: block;
  font-weight: 600;
  margin-bottom: 6px;
  color: #333;
  font-size: 0.95rem;
}

.form-field select,
.form-field input[type="text"],
.form-field input[type="number"],
.form-field textarea {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #ccc;
  border-radius: 6px;
  font-size: 0.95rem;
  box-sizing: border-box;
  font-family: inherit;
}

.form-field textarea {
  resize: vertical;
}

.form-field select:focus,
.form-field input:focus,
.form-field textarea:focus {
  outline: none;
  border-color: #003087;
  box-shadow: 0 0 0 3px rgba(0, 48, 135, 0.1);
}

/* ── Alerts ───────────────────────────────────────────────────────────────── */
.error-banner {
  background: #fef2f2;
  border: 1px solid #fca5a5;
  color: #b91c1c;
  padding: 12px 16px;
  border-radius: 8px;
  margin-bottom: 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.error-banner button {
  background: none;
  border: none;
  color: #b91c1c;
  cursor: pointer;
  font-size: 1.2rem;
  padding: 0;
  line-height: 1;
  flex-shrink: 0;
}

.warning-message {
  color: #b45309;
  font-size: 0.88em;
  margin-top: 6px;
}

.info-notice {
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  color: #1e40af;
  padding: 10px 14px;
  border-radius: 6px;
  margin: 0;
}

.file-list {
  font-size: 0.88em;
  color: #555;
  margin-top: 6px;
}

/* ── Questionnaire section ────────────────────────────────────────────────── */
.questionnaire-section {
  background: #fff;
  border-radius: 10px;
  padding: 24px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.questionnaire-section h3 {
  color: #003087;
  margin-top: 20px;
  margin-bottom: 14px;
}

.findings-summary {
  background: #f0fdf4;
  border: 1px solid #86efac;
  border-radius: 8px;
  padding: 12px 16px;
  margin-bottom: 8px;
}

.findings-summary p {
  margin: 0;
}

/* ── Finding cards ────────────────────────────────────────────────────────── */
.findings-cards {
  margin-bottom: 28px;
}

.findings-cards h3 {
  color: #003087;
  margin-bottom: 14px;
}

.finding-card {
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  padding: 14px 16px;
  margin-bottom: 10px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
}

.finding-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
  gap: 12px;
}

.taxonomy-match {
  font-size: 0.9em;
  color: #4b5563;
  margin: 4px 0;
}

.finding-meta {
  font-size: 0.85em;
  color: #6b7280;
  margin: 4px 0 0;
}

/* ── Severity badges ──────────────────────────────────────────────────────── */
.severity-badge {
  font-size: 0.75em;
  font-weight: 700;
  padding: 3px 10px;
  border-radius: 999px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  white-space: nowrap;
  flex-shrink: 0;
}

.badge-low      { background: #dcfce7; color: #15803d; }
.badge-medium   { background: #fef9c3; color: #854d0e; }
.badge-high     { background: #ffedd5; color: #c2410c; }
.badge-critical { background: #fee2e2; color: #991b1b; }

/* ── Back button ──────────────────────────────────────────────────────────── */
.back-btn {
  background: none;
  border: 1px solid #d1d5db;
  color: #6b7280;
  padding: 8px 20px;
  border-radius: 6px;
  cursor: pointer;
  margin-top: 12px;
  font-size: 0.9rem;
  display: inline-block;
}

.back-btn:hover {
  background: #f9fafb;
  border-color: #9ca3af;
}
```

- [ ] **Step 2: Start the dev server and test the UI end-to-end**

Run from `frontend/`:
```
npm run dev
```

Open `http://localhost:5173` and verify:
1. Two tabs appear: "PDF Scope" and "Image Analysis"
2. "PDF Scope" tab shows the existing upload UI (unchanged)
3. "Image Analysis" tab shows the wizard Step 1 with: building type dropdown, question textarea, image upload, optional PDF upload
4. Select a building type and an image → "Analyse Site" button enables
5. Without API key (demo mode): clicking "Analyse Site" transitions to Step 2 with findings summary + questionnaire
6. Fill in a few answers → click "Generate Estimate" → transitions to Step 3
7. Step 3 shows finding cards with severity badges + cost table + CSV download
8. "← New Analysis" resets to Step 1
9. Switching back to "PDF Scope" tab shows the original flow intact

- [ ] **Step 3: Commit**

```
git add frontend/src/index.css
git commit -m "feat: add styles for tabs, wizard, finding cards, and severity badges"
```

---

## Task 8: Full backend test run and verification

**Files:** None (verification only)

- [ ] **Step 1: Run full backend test suite**

From `backend/`:
```
pytest tests/ -v
```
Expected output (all passing):
```
tests/test_image_utils.py::test_compress_returns_valid_base64 PASSED
tests/test_image_utils.py::test_compress_resizes_large_image PASSED
tests/test_image_utils.py::test_compress_keeps_small_image_dimensions PASSED
tests/test_image_utils.py::test_compress_converts_rgba_to_rgb PASSED
tests/test_intake.py::test_intake_rejects_unsupported_image_type PASSED
tests/test_intake.py::test_intake_rejects_image_over_size_limit PASSED
tests/test_intake.py::test_intake_demo_mode_returns_valid_response PASSED
tests/test_intake.py::test_intake_demo_findings_have_required_fields PASSED
tests/test_visual_estimate.py::test_visual_estimate_demo_returns_estimate PASSED
tests/test_visual_estimate.py::test_visual_estimate_total_matches_items PASSED
tests/test_visual_estimate.py::test_visual_estimate_empty_answers_accepted PASSED
tests/test_visual_estimate.py::test_visual_estimate_no_findings_accepted PASSED
tests/test_visual_estimate.py::test_visual_estimate_with_pdf_summary PASSED
```

- [ ] **Step 2: Run frontend build**

From `frontend/`:
```
npm run build
```
Expected: Build succeeds with no errors or type errors.

- [ ] **Step 3: Final commit**

```
git add -A
git commit -m "feat: image-based defect analysis — complete implementation"
```
