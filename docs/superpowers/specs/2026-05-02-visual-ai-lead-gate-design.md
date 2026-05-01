# Visual AI Lead Gate — Design Spec

**Date:** 2026-05-02  
**Feature:** Lead capture gate for the Visual AI tab  
**Status:** Approved

---

## Problem

The Visual AI tab runs open-ended LLM inference per session. The cost is justified if every user who reaches the tool is a qualified lead. Currently, anyone can use it anonymously.

## Goal

Gate the Visual AI tab behind a one-time lead capture form. Submitted details persist to a local Excel file on the server for sales nurture. Once submitted, the user proceeds directly on all future visits (localStorage flag).

---

## Architecture

### Frontend

**`App.tsx`** gains a `hasSubmittedLead: boolean` state, initialised on mount by reading `localStorage.getItem('wsrg_lead_submitted')`. The Visual AI tab branch becomes:

```tsx
hasSubmittedLead
  ? <ImageWizard />
  : <LeadGateForm onSuccess={() => setHasSubmittedLead(true)} />
```

`onSuccess` sets `localStorage.setItem('wsrg_lead_submitted', 'true')` and flips state. The component swap is animated with the same `animate-in fade-in` classes already in use.

**`LeadGateForm.tsx`** — new self-contained component. Owns form state, client-side validation, and the POST to `/leads`. On success, calls `onSuccess`. On failure, shows an inline error without blocking the user (fail-open: if the backend is down, let them through anyway to avoid losing a lead).

### Backend

**`POST /leads`** endpoint in `main.py`. Receives a JSON body, appends one row to `backend/leads.xlsx` using `openpyxl`. Creates the file with a header row if it does not exist. Returns `200 OK`.

`leads.xlsx` is git-ignored (contains PII).

---

## Form Fields

| Field | Type | Required | Notes |
|---|---|---|---|
| Name | text | yes | Full name |
| Personal Email | email | yes | Validated format |
| Company / Organisation | text | yes | |
| Phone | tel | no | |
| Your Role | select | yes | See options below |
| Marketing consent | checkbox | yes | Must be checked to submit |

**Role options:** Project Manager, Quantity Surveyor, Builder / Contractor, Engineer, Architect, Other

---

## Consent Copy

> "I agree to receive updates, the WSRG weekly newsletter, and commercial communications from WS Remedial Group. You can unsubscribe at any time."

Checkbox must be ticked. The submit button is disabled until all required fields are valid and the checkbox is checked.

---

## Data Flow

```
User fills form → client validates → POST /leads (JSON)
  → backend appends row to leads.xlsx
  → 200 OK
  → frontend sets localStorage flag
  → ImageWizard renders
```

**Fail-open:** if `/leads` returns a non-200, the frontend logs the error but still calls `onSuccess`. We never turn away a lead because of a server hiccup.

---

## Excel Schema

`backend/leads.xlsx` columns (row 1 = header, appended from row 2):

| Timestamp | Name | Email | Company | Phone | Role | Consent |
|---|---|---|---|---|---|---|
| ISO 8601 UTC | string | string | string | string | string | TRUE |

---

## Error Handling

- **Required field empty:** inline red helper text below the field, submit stays disabled.
- **Invalid email format:** inline validation on blur.
- **Backend error:** toast-style error message above submit button; user is still let through (fail-open).
- **localStorage unavailable:** treat as not-submitted (private browsing edge case); form shows every session.

---

## Out of Scope

- Authentication / JWT (listed as a future next step in session_recap.md)
- Unsubscribe flow / preference centre
- Deduplication of leads in the Excel file
- Admin UI to view leads
