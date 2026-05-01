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
