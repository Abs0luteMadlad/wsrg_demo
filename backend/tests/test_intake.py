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
