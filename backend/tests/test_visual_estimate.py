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
