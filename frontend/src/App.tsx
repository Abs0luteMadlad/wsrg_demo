import { useState, useEffect } from 'react'
import axios from 'axios'
import './index.css'
import ImageWizard from './components/ImageWizard';
import LeadGateForm from './components/LeadGateForm';
import { OrbGrid } from './components/ui/orb-grid';
import { FileText, Image as ImageIcon, Download, UploadCloud, AlertCircle } from 'lucide-react';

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
  const [activeTab, setActiveTab] = useState<'pdf' | 'image'>('pdf')
  const [hasSubmittedLead, setHasSubmittedLead] = useState(false)

  useEffect(() => {
    setHasSubmittedLead(localStorage.getItem('wsrg_lead_submitted') === 'true')
  }, []);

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
    <main className="relative min-h-screen w-full overflow-x-hidden flex flex-col items-center bg-white">
      {/* Background Component */}
      <OrbGrid className="opacity-100" />

      <div className="relative z-10 w-full max-w-5xl px-4 py-12 md:py-24">
        <header className="mb-16 text-center">
          <div className="inline-flex items-center justify-center p-2 mb-6 bg-slate-100/50 backdrop-blur-sm border border-slate-200/50 rounded-2xl">
             <div className="px-4 py-1 font-black text-slate-500 tracking-[0.2em] text-[10px] uppercase">WSRG Internal Intelligence</div>
          </div>
          <h1 className="text-5xl md:text-7xl font-black text-slate-950 tracking-tighter mb-6">
            Estimating <span className="text-accent-magenta">Assistant</span>
          </h1>
          <p className="text-slate-500 max-w-xl mx-auto text-lg md:text-xl font-medium leading-relaxed">
            Automating remedial construction costings with visual AI and enterprise grounding.
          </p>
        </header>

        {/* Tab Switcher */}
        <div className="glass-card p-1.5 mb-12 max-w-sm mx-auto flex gap-1 bg-white/50 border-slate-200/30">
          <button
            className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-2xl text-xs font-bold uppercase tracking-widest transition-all ${
              activeTab === 'pdf' 
                ? 'bg-slate-900 text-white shadow-xl shadow-slate-900/20' 
                : 'text-slate-400 hover:text-slate-600 hover:bg-slate-100'
            }`}
            onClick={() => setActiveTab('pdf')}
          >
            <FileText size={16} />
            PDF Scope
          </button>
          <button
            className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-2xl text-xs font-bold uppercase tracking-widest transition-all ${
              activeTab === 'image' 
                ? 'bg-primary text-white shadow-xl shadow-primary/20' 
                : 'text-slate-400 hover:text-slate-600 hover:bg-slate-100'
            }`}
            onClick={() => setActiveTab('image')}
          >
            <ImageIcon size={16} />
            Visual AI
          </button>
        </div>

        {activeTab === 'pdf' ? (
          <div className="space-y-10 animate-in fade-in slide-in-from-bottom-6 duration-700">
            <section className="glass-card p-10 md:p-16 text-center">
              <div className="w-20 h-20 bg-primary/5 rounded-[2.5rem] flex items-center justify-center mx-auto mb-8 text-primary border border-primary/10">
                <UploadCloud size={36} />
              </div>
              <h3 className="text-2xl font-black text-slate-900 mb-3">Tender Document Intake</h3>
              <p className="text-slate-500 mb-10 max-w-sm mx-auto font-medium">
                Upload your project brief (PDF) to extract items and apply Sydney benchmark rates.
              </p>
              
              <div className="flex flex-col items-center gap-8">
                <label className="relative group cursor-pointer">
                  <input type="file" accept=".pdf" className="hidden" onChange={handleFileChange} />
                  <div className="btn-secondary group-hover:border-slate-300 transition-all px-12 py-4">
                    {file ? file.name : 'Select PDF Document'}
                  </div>
                </label>

                <button 
                  className="btn-primary w-full max-w-sm py-4 text-base" 
                  onClick={processFile} 
                  disabled={!file || loading}
                >
                  {loading ? (
                    <><span className="loading-spinner mr-3"></span>Processing Pipeline...</>
                  ) : (
                    'Generate Commercial Estimate'
                  )}
                </button>
              </div>

              {error && (
                <div className="mt-10 p-5 bg-red-50 border border-red-100 rounded-2xl text-red-600 flex items-center justify-center gap-3">
                  <AlertCircle size={20} />
                  <span className="text-sm font-bold tracking-tight">{error}</span>
                </div>
              )}
            </section>

            {result && (
              <section className="glass-card overflow-hidden animate-in fade-in zoom-in-95 duration-700 border-primary/5 shadow-primary/5">
                <div className="p-10 md:p-12 border-b border-slate-100 bg-slate-50/30 flex flex-col md:flex-row md:items-center justify-between gap-8">
                  <div>
                    <h2 className="text-3xl font-black text-slate-950 mb-3 leading-tight">{result.project_name}</h2>
                    <p className="text-slate-500 max-w-xl text-sm font-medium leading-relaxed">
                      <span className="text-slate-900 font-bold uppercase tracking-widest text-[10px] block mb-1">Executive Summary</span> 
                      {result.scope_summary}
                    </p>
                  </div>
                  <button className="btn-primary gap-2 whitespace-nowrap bg-primary shadow-primary/20 hover:bg-slate-900" onClick={downloadCSV}>
                    <Download size={18} />
                    Export CSV
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-slate-50/50">
                        <th className="px-10 py-6 text-left text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] border-b border-slate-100">Service Line Item</th>
                        <th className="px-6 py-6 text-center text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] border-b border-slate-100">Qty</th>
                        <th className="px-6 py-6 text-center text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] border-b border-slate-100">Unit</th>
                        <th className="px-6 py-6 text-right text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] border-b border-slate-100">Rate (AUD)</th>
                        <th className="px-10 py-6 text-right text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] border-b border-slate-100">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white/40">
                      {result.items.map((item, index) => (
                        <tr key={index} className="hover:bg-slate-50/80 transition-colors group">
                          <td className="px-10 py-8">
                            <div className="font-bold text-slate-900 group-hover:text-accent-magenta transition-colors text-base">{item.item}</div>
                            {item.notes && <div className="mt-2 text-[11px] text-slate-400 leading-relaxed italic font-medium">{item.notes}</div>}
                          </td>
                          <td className="px-6 py-8 text-center text-slate-950 font-black text-sm">{item.quantity}</td>
                          <td className="px-6 py-8 text-center text-slate-400 text-[10px] font-black uppercase tracking-[0.1em]">{item.unit}</td>
                          <td className="px-6 py-8 text-right text-slate-600 font-bold">${item.unit_price.toLocaleString()}</td>
                          <td className="px-10 py-8 text-right font-black text-slate-950 text-base">${item.total_price.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-950 text-white">
                        <td colSpan={4} className="px-10 py-10 text-right font-black text-slate-400 uppercase tracking-[0.3em] text-[10px]">
                          Project Value (Excl. GST)
                        </td>
                        <td className="px-10 py-10 text-right font-black text-3xl tracking-tighter">
                          ${result.total_estimate.toLocaleString()}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                <div className="p-8 bg-white border-t border-slate-100 flex items-center gap-4 text-slate-400">
                  <AlertCircle size={18} className="text-accent-magenta" />
                  <p className="text-xs font-bold uppercase tracking-widest leading-loose">
                    Commercial grounding: Sydney Benchmark Rates (Q2 2026). Technical validation required.
                  </p>
                </div>
              </section>
            )}
          </div>
        ) : (
          hasSubmittedLead
            ? (
              <div className="animate-in fade-in slide-in-from-bottom-6 duration-700">
                <ImageWizard />
              </div>
            )
            : (
              <LeadGateForm onSuccess={() => setHasSubmittedLead(true)} />
            )
        )}
      </div>

      <footer className="mt-auto py-16 w-full text-center border-t border-slate-100">
        <p className="text-[10px] font-black text-slate-300 uppercase tracking-[0.4em]">
          WS Remedial Group 
          <span className="mx-4 text-slate-200">|</span>
          Advanced Estimating Systems
        </p>
      </footer>
    </main>
  )
}

export default App
