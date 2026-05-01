from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
import uvicorn
import os
from pypdf import PdfReader
import io
import httpx
import json
import logging
from pydantic import BaseModel
import base64
from typing import Dict, List, Optional
from PIL import Image
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="WSRG AI Estimating Assistant API")

# Configure CORS - In production this should be restricted
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB

class EstimateItem(BaseModel):
    item: str
    quantity: str
    unit: str
    unit_price: float
    total_price: float
    notes: Optional[str] = None

class EstimateResponse(BaseModel):
    project_name: str
    scope_summary: str
    items: List[EstimateItem]
    total_estimate: float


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
                # Basic validation that it matches our model
                return EstimateResponse(**estimate_data)
            except (json.JSONDecodeError, ValueError) as e:
                logger.error(f"Failed to parse LLM JSON: {e}. Raw content: {raw_content}")
                raise HTTPException(status_code=500, detail="Failed to parse structured data from LLM.")

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Unexpected error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="An unexpected error occurred while processing the document.")

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)
