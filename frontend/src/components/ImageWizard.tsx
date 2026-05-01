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
