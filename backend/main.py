from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
import uvicorn
import os
from pypdf import PdfReader
import io
import httpx
import json
import logging
from pydantic import BaseModel, field_validator
import base64
from typing import Dict, List, Literal, Optional
from PIL import Image
from dotenv import load_dotenv
from datetime import datetime, timezone
import openpyxl
from pathlib import Path

# Load environment variables
load_dotenv()

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[
        logging.FileHandler("analysis.log"),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger(__name__)

app = FastAPI(title="WSRG AI Estimating Assistant API")

# Configure CORS — set ALLOWED_ORIGINS env var in production (comma-separated)
_origins = os.getenv("ALLOWED_ORIGINS", "*")
ALLOWED_ORIGINS = ["*"] if _origins == "*" else [o.strip() for o in _origins.split(",")]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB

LEADS_FILE = Path("leads.xlsx")
LEADS_HEADERS = ["Timestamp", "Name", "Email", "Company", "Phone", "Role", "Consent"]

class EstimateItem(BaseModel):
    item: str
    quantity: str
    unit: str
    unit_price: float
    total_price: float
    notes: Optional[str] = None

    @field_validator("quantity", mode="before")
    @classmethod
    def quantity_to_str(cls, v):
        return str(v)

class EstimateResponse(BaseModel):
    project_name: str
    scope_summary: str
    items: List[EstimateItem]
    total_estimate: float


class VisualFinding(BaseModel):
    defect: str
    taxonomy_match: str
    severity: Literal["Low", "Medium", "High", "Critical"]
    location: str
    estimated_qty: Optional[str] = None
    notes: Optional[str] = None


class QuestionnaireItem(BaseModel):
    id: str
    question: str
    type: Literal["text", "number", "select"]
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

class LeadRequest(BaseModel):
    name: str
    email: str
    company: str
    phone: Optional[str] = ""
    role: str
    consent: bool

def clean_json_content(content: str) -> str:
    """Strips markdown code fences and extra text from LLM response."""
    content = content.strip()
    if content.startswith("```json"):
        content = content[7:]
    if content.startswith("```"):
        content = content[3:]
    if content.endswith("```"):
        content = content[:-3]
    return content.strip()

def repair_json(content: str) -> str:
    """Fixes common LLM JSON defects: trailing commas and thousands-separator commas in numbers."""
    import re
    # Remove trailing commas before ] or }
    content = re.sub(r",(\s*[}\]])", r"\1", content)
    # Remove thousands-separator commas from number literals (e.g. 319,790.0 → 319790.0).
    # Apply in a loop to handle multi-group separators like 1,234,567.
    while True:
        fixed = re.sub(r'(\d),(\d{3})(?!\d)', r"\1\2", content)
        if fixed == content:
            break
        content = fixed
    return content

def load_grounding_data():
    """Loads rates and taxonomy for prompt grounding."""
    try:
        with open("rates.json", "r") as f:
            rates = json.load(f)
        with open("taxonomy.json", "r") as f:
            taxonomy = json.load(f)
        return rates, taxonomy
    except Exception as e:
        logger.error(f"Error loading grounding data: {e}")
        return [], []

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
        f"Estimator Notes: {user_question}\n"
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
        async with httpx.AsyncClient() as http_client:
            response = await http_client.post(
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
    logger.info(f"Raw LLM Response: {raw_content}")
    clean_content = clean_json_content(raw_content)

    try:
        data = json.loads(clean_content)
    except json.JSONDecodeError:
        try:
            data = json.loads(repair_json(clean_content))
            logger.warning("Intake JSON required trailing-comma repair.")
        except json.JSONDecodeError as e:
            logger.error(f"Failed to parse intake JSON: {e}. Raw: {raw_content}")
            raise HTTPException(
                status_code=500,
                detail="Analysis failed to return structured data. Try again or reduce the number of images.",
            )
    try:
        return IntakeResponse(**data)
    except ValueError as e:
        logger.error(f"Intake JSON schema mismatch: {e}. Data: {data}")
        raise HTTPException(
            status_code=500,
            detail="Analysis failed to return structured data. Try again or reduce the number of images.",
        )


@app.post("/estimate/visual", response_model=EstimateResponse)
async def visual_estimate(request: VisualEstimateRequest):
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

    rates, taxonomy = load_grounding_data()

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
        async with httpx.AsyncClient() as http_client:
            response = await http_client.post(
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
    logger.info(f"Raw LLM Response: {raw_content}")
    clean_content = clean_json_content(raw_content)

    try:
        estimate_data = json.loads(clean_content)
    except json.JSONDecodeError:
        try:
            estimate_data = json.loads(repair_json(clean_content))
            logger.warning("Visual estimate JSON required trailing-comma repair.")
        except json.JSONDecodeError as e:
            logger.error(f"Failed to parse visual estimate JSON: {e}. Raw: {raw_content}")
            raise HTTPException(
                status_code=500,
                detail="Estimate generation failed. Please go back and try again.",
            )
    try:
        return EstimateResponse(**estimate_data)
    except ValueError as e:
        logger.error(f"Visual estimate JSON schema mismatch: {e}. Data: {estimate_data}")
        raise HTTPException(
            status_code=500,
            detail="Estimate generation failed. Please go back and try again.",
        )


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


@app.get("/")
async def root():
    return {"message": "WSRG AI Estimating Assistant API is running"}

@app.post("/estimate", response_model=EstimateResponse)
async def create_estimate(file: UploadFile = File(...)):
    if not file.filename.endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported")
    
    # Check file size
    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="File too large. Maximum size is 10MB.")
    
    try:
        pdf_reader = PdfReader(io.BytesIO(contents))
        text = ""
        for page in pdf_reader.pages:
            text += page.extract_text()
        
        if not text.strip():
            raise HTTPException(status_code=400, detail="Could not extract text from PDF. It might be a scanned image or empty.")

        api_key = os.getenv("OPENROUTER_API_KEY")
        
        rates, taxonomy = load_grounding_data()
        
        system_prompt = (
            "You are the AI estimating assistant for WS Remedial Group (WSRG), a Sydney-based remedial building contractor. "
            "Your job is to produce a preliminary cost estimate from a Scope of Work document. "
            "WSRG operates across Civil Infrastructure, Industrial Facilities, Commercial Buildings, and Residential & Strata sectors.\n\n"
            "## WSRG Trade Categories & Indicative Rate Ranges\n"
            "Use these as anchors. Adjust based on scope complexity and quantities.\n"
            f"{json.dumps(rates, indent=2)}\n\n"
            "## WSRG Taxonomy of Services\n"
            f"{json.dumps(taxonomy, indent=2)}\n\n"
            "## Rules\n"
            "1. Extract ALL line items mentioned in the scope. Do not skip items.\n"
            "2. If a quantity is not explicitly stated, estimate it and mark notes as 'QTY ESTIMATED'.\n"
            "3. If a scope item doesn't match a known trade, use your best judgment and flag it.\n"
            "4. total_estimate MUST equal the sum of all item total_price values.\n"
            "5. unit_price and total_price must be numbers, not strings.\n"
            "6. quantity must be a string (e.g., '15', '~25', 'TBC').\n"
            "7. Return ONLY valid JSON matching the requested schema. No markdown, no preamble."
        )

        user_prompt = (
            f"Extract the project name, provide a brief scope summary, and list line items with estimated quantities, units, and rates for the following text:\n\n{text}\n\n"
            "Return ONLY a JSON object matching this structure: "
            "{\"project_name\": \"\", \"scope_summary\": \"\", \"items\": [{\"item\": \"\", \"quantity\": \"\", \"unit\": \"\", \"unit_price\": 0.0, \"total_price\": 0.0, \"notes\": \"\"}], \"total_estimate\": 0.0}"
        )

        if not api_key:
            # Fallback for demo mode if no API key is provided
            logger.warning("No OPENROUTER_API_KEY found. Returning mock data.")
            return {
                "project_name": "Sample Remedial Project (Demo Mode)",
                "scope_summary": "Extracted from PDF: Structural repair and waterproofing of a multi-level basement.",
                "items": [
                    {"item": "Concrete Spall Repair", "quantity": "15", "unit": "sqm", "unit_price": 280.0, "total_price": 4200.0, "notes": "High-strength repair mortar"},
                    {"item": "Liquid Waterproofing Membrane", "quantity": "45", "unit": "sqm", "unit_price": 65.0, "total_price": 2925.0, "notes": "Double coat polyurethane"},
                    {"item": "Crack Injection (Epoxy)", "quantity": "12", "unit": "lm", "unit_price": 110.0, "total_price": 1320.0, "notes": "Low-viscosity injection"}
                ],
                "total_estimate": 8445.0
            }

        async with httpx.AsyncClient() as client:
            response = await client.post(
                "https://openrouter.ai/api/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json"
                },
                json={
                    "model": "anthropic/claude-3-haiku",
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt}
                    ],
                    "response_format": {"type": "json_object"}
                },
                timeout=90.0
            )
            
            if response.status_code != 200:
                logger.error(f"LLM API error: {response.status_code} - {response.text}")
                raise HTTPException(status_code=502, detail="External LLM service failed to process the request.")
            
            result = response.json()
            raw_content = result['choices'][0]['message']['content']
            clean_content = clean_json_content(raw_content)
            
            try:
                estimate_data = json.loads(clean_content)
            except json.JSONDecodeError:
                try:
                    estimate_data = json.loads(repair_json(clean_content))
                    logger.warning("JSON required trailing-comma repair before parsing.")
                except json.JSONDecodeError as e:
                    logger.error(f"Failed to parse LLM JSON: {e}. Raw content: {raw_content}")
                    raise HTTPException(status_code=500, detail="Failed to parse structured data from LLM.")
            try:
                # Basic validation that it matches our model
                return EstimateResponse(**estimate_data)
            except ValueError as e:
                logger.error(f"LLM JSON schema mismatch: {e}. Data: {estimate_data}")
                raise HTTPException(status_code=500, detail="Failed to parse structured data from LLM.")

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Unexpected error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="An unexpected error occurred while processing the document.")

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)
