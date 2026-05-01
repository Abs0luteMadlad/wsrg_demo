# Implementation Plan: Image-Based Defect Analysis

## Objective
Add a multi-modal feature to the WSRG AI Estimating Assistant, allowing users to upload site photos. The system will analyze these photos using a Vision LLM (e.g., Claude 3.5 Sonnet) to identify construction defects, map them to WSRG's standard taxonomy, and generate preliminary estimation items based on visual evidence.

## Key Files & Context
- `backend/main.py`: New endpoint and vision prompt logic.
- `backend/requirements.txt`: Add image processing libraries (if necessary, though OpenRouter accepts base64).
- `frontend/src/App.tsx`: UI updates for image upload and displaying visual analysis results.
- `frontend/src/index.css`: Styling for the new media upload section.

## Implementation Steps

### Phase 1: Backend Setup
1. **Update Requirements**: 
   - Ensure `Pillow` (PIL) is added to `requirements.txt` for server-side image resizing and compression (vital for controlling token costs and reducing latency).
2. **New Endpoint (`/analyze-images`)**:
   - Create an endpoint in `main.py` accepting multiple `UploadFile` objects (restricted to `.jpg`, `.jpeg`, `.png`).
   - Implement a utility function to open, compress, and convert images to Base64 format.
3. **Vision LLM Integration**:
   - Construct a new Vision Prompt that includes WSRG's `taxonomy.json`.
   - Call OpenRouter using a vision-capable model (e.g., `anthropic/claude-3.5-sonnet` or `openai/gpt-4o`).
   - The prompt should instruct the AI to identify defects, map them to the taxonomy, and estimate severity/quantities where possible.
   - Return a structured JSON response (e.g., `{"visual_findings": [{"defect": "...", "taxonomy_match": "...", "severity": "...", "estimated_qty": "...", "notes": "..."}]}`).

### Phase 2: Frontend Integration
1. **Media Upload UI**:
   - Add a multiple file input to `App.tsx` specifically for images, alongside the existing PDF upload.
2. **Analysis Flow**:
   - Create a state to hold `visualFindings`.
   - Implement a function `processImages()` that sends the images to the new `/analyze-images` endpoint.
3. **Display Results**:
   - Render a new section above the final estimate table showing "Visual Inspection Findings" with the AI's assessment of the photos.

### Phase 3: (Future/Stretch) Combined Context
- Update the main `/estimate` endpoint to optionally accept both a PDF and Base64 images simultaneously, allowing the LLM to cross-reference the written scope with the visual evidence to produce a highly accurate, combined cost estimate.

## Verification & Testing
1. Upload a sample image of concrete spalling and verify the backend successfully compresses it and returns a valid JSON response mapping it to "Concrete Cancer Repair (Spall Repair)".
2. Ensure the frontend gracefully handles image processing errors (e.g., file too large, invalid format).
3. Verify that the UI clearly distinguishes between PDF-extracted scope items and image-identified defects.
