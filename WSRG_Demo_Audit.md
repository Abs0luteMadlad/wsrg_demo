# WSRG Demo — End-to-End Audit

> **Project**: AI Estimating Assistant for WS Remedial Group  
> **Purpose**: Job application prototype — demonstrates automated preliminary cost estimation from Scope of Work PDFs  
> **Stack**: FastAPI + pypdf + OpenRouter (Claude 3 Haiku) → React + Vite + TypeScript

---

## Verdict: Will This Work With Real Clients?

**Not yet.** It's a solid *concept demo* but it would fail on real-world Scope of Work documents in several predictable ways. The core issue is that the LLM is operating almost blind — it gets raw PDF text and a generic prompt, with no grounding in WSRG's actual rate book, trade categories, or estimation methodology.

Below is a full breakdown.

---

## 1. Architecture Assessment

| Layer | What's There | Assessment |
|-------|-------------|------------|
| **PDF Ingestion** | `pypdf` text extraction | ⚠️ Fragile — will fail on scanned PDFs, image-heavy docs, tables extracted as garbled text |
| **LLM Call** | Single-shot prompt to Claude 3 Haiku via OpenRouter | ⚠️ No validation, no retry, no streaming, generic prompt |
| **Response Parsing** | `json.loads()` on raw LLM output | 🔴 Will crash on malformed JSON — no fallback |
| **Backend API** | Single `/estimate` endpoint, FastAPI | ✅ Clean but minimal |
| **Frontend** | React + TypeScript, file upload → table display | ✅ Functional, but basic UX |
| **Error Handling** | Catch-all `Exception → 500` | ⚠️ Leaks internal errors to client |

---

## 2. Critical Failure Modes (Real Client PDFs)

### 🔴 PDF Extraction Will Break
Real scope-of-work documents from strata managers, engineers, and building consultants are frequently:
- **Scanned images** (pypdf extracts nothing)
- **Complex table layouts** (quantities get jumbled)
- **Multi-section with appendices** (noise drowns out the actual scope)

**Fix**: Add OCR fallback (`pytesseract` or `pdf2image` + an OCR service). Validate extracted text length and warn the user if extraction looks sparse.

### 🔴 JSON Parsing Will Crash
Line 105: `json.loads(result['choices'][0]['message']['content'])` — if the LLM returns *anything* other than perfect JSON (a markdown fence, a preamble sentence, trailing text), this crashes with a 500 error that leaks the exception message to the client.

**Fix**: Strip markdown fences, attempt `json.loads()` in a try/except, use regex extraction as fallback, and validate against the Pydantic model before returning.

### 🔴 Hallucinated Rates
The LLM is told to "apply typical Australian remedial construction rates" but has **zero ground truth**. It will:
- Invent plausible-sounding but wrong unit rates
- Miss trade-specific items (e.g., helical ties, hydrophilic waterstops)
- Confuse sqm vs lm vs each

This is the single biggest credibility risk if shown to a real estimator.

---

## 3. Security & Production Concerns

| Issue | Severity | Detail |
|-------|----------|--------|
| **CORS `allow_origins=["*"]`** | ⚠️ Medium | Fine for demo, must be locked down for production |
| **No file size limit** | ⚠️ Medium | A 200MB PDF will exhaust memory — add `UploadFile` size validation |
| **No auth** | ⚠️ Medium | Anyone can hit `/estimate` and burn OpenRouter credits |
| **API key in env var** | ✅ OK | But `python-dotenv` is in requirements yet never imported/used in `main.py` |
| **Error detail leakage** | ⚠️ Medium | `detail=str(e)` on line 109 can expose stack traces, file paths, API keys in error messages |
| **No rate limiting** | ⚠️ Medium | Trivial to DoS the LLM budget |
| **Hardcoded `localhost:8000`** | ⚠️ Low | Frontend has hardcoded backend URL — needs env-based config for deployment |

---

## 4. Prompt Engineering — Current vs. Improved

### Current System Prompt (Weak)
```
You are an expert remedial construction estimator for WS Remedial Group.
Analyze the provided scope of work and generate a structured preliminary cost estimate in JSON format.
WS Remedial specializes in waterproofing, structural repair, and construction solutions.
Focus on extracting specific quantities (sqm, lm, liters, etc.) and applying typical Australian remedial construction rates.
Be professional and accurate.
```

**Problems:**
- No rate anchoring — the LLM guesses every price
- No trade taxonomy — it doesn't know WSRG's actual service categories
- No output validation rules (e.g., total must equal sum of line items)
- "Be professional and accurate" is a no-op instruction

### Recommended System Prompt (with Context Injection)

```
You are the AI estimating assistant for WS Remedial Group (WSRG), a Sydney-based
remedial building contractor. Your job is to produce a preliminary cost estimate
from a Scope of Work document.

## WSRG Trade Categories & Indicative Rate Ranges (AUD, ex-GST)
Use these as anchors. Adjust based on scope complexity, access difficulty, and quantities.

| Trade | Unit | Rate Range |
|-------|------|------------|
| Concrete spall repair (patch) | per sqm | $280–$450 |
| Concrete spall repair (overhead) | per sqm | $380–$600 |
| Crack injection — epoxy | per lm | $90–$150 |
| Crack injection — polyurethane | per lm | $70–$120 |
| Waterproofing membrane (liquid applied) | per sqm | $55–$85 |
| Waterproofing membrane (sheet) | per sqm | $65–$100 |
| Joint sealant replacement | per lm | $35–$65 |
| Helical tie installation | per each | $85–$130 |
| Protective coating | per sqm | $25–$45 |
| Scaffold / access | per sqm face area | $30–$55 |
| Mobilisation & site setup | lump sum | $2,500–$8,000 |

## Rules
1. Extract ALL line items mentioned in the scope. Do not skip items.
2. If a quantity is not explicitly stated, estimate it and mark notes as "QTY ESTIMATED".
3. If a scope item doesn't match a known trade, use your best judgment and flag it.
4. total_estimate MUST equal the sum of all item total_price values.
5. unit_price and total_price must be numbers, not strings.
6. quantity must be a string (e.g., "15", "~25", "TBC").

## Output Format
Return ONLY valid JSON matching this schema — no markdown, no preamble:
{
  "project_name": "",
  "scope_summary": "",
  "items": [{"item": "", "quantity": "", "unit": "", "unit_price": 0.0, "total_price": 0.0, "notes": ""}],
  "total_estimate": 0.0
}
```

---

## 5. Context You Can Add to Dramatically Improve Performance

### A. Rate Book (Highest Impact)
Create a `rates.json` or `rates.csv` with WSRG's actual unit rates per trade item. Inject the relevant rates into the prompt. Even indicative ranges (as shown above) would be a massive improvement over hallucinated prices.

### B. Past Estimate Templates
If you have access to even 2–3 completed estimates from real WSRG jobs, you can:
- Use them as few-shot examples in the prompt
- Extract the taxonomy of trade items WSRG actually uses
- Ground the LLM in the format and level of detail expected

### C. Trade Item Taxonomy
A simple list like:
```json
[
  "Concrete Cancer Repair",
  "Structural Crack Repair (Epoxy Injection)",
  "Balcony Waterproofing (Liquid Membrane)",
  "Expansion Joint Replacement",
  "Protective Anti-Carbonation Coating",
  "Helical Tie Installation",
  "Scaffold Access"
]
```
This constrains the LLM to use WSRG's actual terminology instead of generic construction terms.

### D. PDF Pre-processing Context
Add a pre-processing step that:
1. Detects if the PDF is scanned (text length < threshold) and routes to OCR
2. Identifies the document structure (table of contents, item numbering scheme)
3. Extracts only the relevant scope sections (skip cover pages, T&Cs, appendices)

### E. Two-Pass LLM Strategy
Instead of a single monolithic prompt:
1. **Pass 1 — Extraction**: "Extract all scope items, quantities, and units from this text. Return as JSON."
2. **Pass 2 — Pricing**: "Given these extracted items, apply WSRG rates and produce the estimate."

This separates extraction accuracy from pricing accuracy and makes each step more debuggable.

---

## 6. Quick Wins (Can Fix in 30 Minutes)

| # | Fix | Impact |
|---|-----|--------|
| 1 | Add JSON parsing resilience (strip fences, retry, validate) | 🔴 Prevents crashes |
| 2 | Add rate ranges to the system prompt | 🔴 Stops hallucinated prices |
| 3 | Add file size limit (e.g., 10MB) | ⚠️ Prevents OOM |
| 4 | Import and use `dotenv.load_dotenv()` in main.py | ⚠️ Actually loads `.env` file |
| 5 | Add `response_format: { type: "json_object" }` validation on the response | ⚠️ Already there, but add client-side validation too |
| 6 | Replace `catch Exception` with specific error types | ⚠️ Better error messages |
| 7 | Add a "Download as CSV/PDF" button on the frontend | ✨ Polish for the demo |
| 8 | Make backend URL configurable via env in frontend | ⚠️ Deploy-ready |

---

## 7. Summary

| Dimension | Score | Notes |
|-----------|-------|-------|
| **Concept & Relevance** | ⭐⭐⭐⭐⭐ | Perfect fit for the role — shows you understand the business problem |
| **Code Quality** | ⭐⭐⭐ | Clean but minimal. No tests, no error resilience, no logging |
| **Real-World Readiness** | ⭐⭐ | Would fail on most real PDFs and produce unreliable pricing |
| **Prompt Engineering** | ⭐⭐ | Generic prompt with no domain grounding |
| **UI/UX** | ⭐⭐⭐ | Functional and branded, but basic |
| **Security** | ⭐⭐ | Open CORS, no auth, no rate limiting, error leakage |

**Bottom line**: The architecture is sound and the concept is excellent. The gap is entirely in **domain context** — the LLM needs rate anchors, trade taxonomy, and real examples to produce estimates that an actual estimator would take seriously. The prompt improvements alone would take this from "nice demo" to "genuinely useful tool."
