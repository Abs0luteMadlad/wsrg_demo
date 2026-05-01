# WS Remedial Group — AI Estimating Assistant Demo

This is a working prototype built for the AI & Automation Specialist role application. It demonstrates how AI can automate the initial stage of remedial construction estimation by extracting data from Scope of Work PDFs.

## Tech Stack
- **Backend:** FastAPI, pypdf, OpenRouter (Claude 3 Haiku)
- **Frontend:** React (TypeScript), Vite, Axios, Vanilla CSS

## Setup Instructions

### 1. Backend Setup
```bash
cd backend
pip install -r requirements.txt
# Set your OpenRouter API Key (Optional, will use mock data if not set)
$env:OPENROUTER_API_KEY="your_api_key_here"
python main.py
```
Backend will run at `http://localhost:8000`.

### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Frontend will run at `http://localhost:3000`.

## Features
- **PDF Extraction:** Uses `pypdf` to read scope documents.
- **Structured JSON Output:** Uses Claude 3 Haiku to extract project details and line items.
- **Remedial Focus:** Tailored for waterproofing, concrete repair, and structural works.
- **Professional UI:** Styled with WS Remedial Group brand colors.
