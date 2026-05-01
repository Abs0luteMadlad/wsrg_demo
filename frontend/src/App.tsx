import { useState } from 'react'
import axios from 'axios'
import './index.css'
import ImageWizard from './components/ImageWizard';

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

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8000';

function App() {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<EstimateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'pdf' | 'image'>('pdf');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setFile(e.target.files[0]);
    }
  };

  const processFile = async () => {
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);
    
    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await axios.post<EstimateResponse>(`${BACKEND_URL}/estimate`, formData);
      setResult(response.data);
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.detail || 'Error processing file. Ensure backend is running.');
    } finally {
      setLoading(false);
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
      `"${(item.notes || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.join(',')),
      ['', '', '', 'Total Estimate', result.total_estimate, ''].join(',')
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `WSRG_Estimate_${result.project_name.replace(/\s+/g, '_')}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="container">
      <header>
        <h1>WS Remedial Group — AI Estimating Assistant</h1>
      </header>

      <div className="tab-bar">
        <button
          className={`tab ${activeTab === 'pdf' ? 'tab-active' : ''}`}
          onClick={() => setActiveTab('pdf')}
        >
          PDF Scope
        </button>
        <button
          className={`tab ${activeTab === 'image' ? 'tab-active' : ''}`}
          onClick={() => setActiveTab('image')}
        >
          Image Analysis
        </button>
      </div>

      {activeTab === 'pdf' ? (
        <>
          <section className="upload-section">
            <h3>Upload Scope of Work (PDF)</h3>
            <p style={{fontSize: '0.9em', color: '#666', marginBottom: '15px'}}>
              Max file size: 10MB. AI will apply WSRG trade rates and taxonomy.
            </p>
            <input type="file" accept=".pdf" onChange={handleFileChange} />
            <br />
            <button 
              className="upload-btn" 
              onClick={processFile} 
              disabled={!file || loading}
            >
              {loading ? <><span className="loading-spinner"></span>Processing...</> : 'Generate Preliminary Estimate'}
            </button>
            {error && <p className="error-message">{error}</p>}
          </section>

          {result && (
            <section className="result-section">
              <div className="project-header">
                <div className="project-info">
                  <h2>{result.project_name}</h2>
                  <p><strong>Summary:</strong> {result.scope_summary}</p>
                </div>
                <button className="download-btn" onClick={downloadCSV}>
                  Download CSV
                </button>
              </div>

              <table>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Qty</th>
                    <th>Unit</th>
                    <th>Rate (AUD)</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((item, index) => (
                    <tr key={index}>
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
                    <td colSpan={4} style={{textAlign: 'right'}}>Total Estimated Cost (Excl. GST):</td>
                    <td>${result.total_estimate.toLocaleString()}</td>
                  </tr>
                </tbody>
              </table>
              <p className="disclaimer">
                * This is an AI-generated preliminary estimate grounded in WSRG's rate book. For internal evaluation only.
              </p>
            </section>
          )}
        </>
      ) : (
        <ImageWizard />
      )}
    </div>
  )
}

export default App
