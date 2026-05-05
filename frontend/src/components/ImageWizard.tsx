import { useState } from 'react';
import axios from 'axios';
import { 
  Building2, 
  ClipboardCheck, 
  ArrowRight, 
  ArrowLeft, 
  Camera, 
  CheckCircle2, 
  AlertCircle,
  FileSearch,
  Zap,
  Clock,
  Trash2,
  UploadCloud,
  Download,
  FileText
} from 'lucide-react';
import { cn } from '../lib/utils';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8000';

const BUILDING_TYPES = [
  'Civil Infrastructure',
  'Industrial Facilities',
  'Commercial Buildings',
  'Residential & Strata',
];

const SEVERITY_BADGE_CLASSES: Record<string, string> = {
  Low: 'bg-blue-50 text-blue-600',
  Medium: 'bg-sky-50 text-sky-600',
  High: 'bg-indigo-50 text-indigo-600',
  Critical: 'bg-red-50 text-red-600',
};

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

type WizardStep = 1 | 2 | 3;

export default function ImageWizard() {
  const [step, setStep] = useState<WizardStep>(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1 Data
  const [buildingType, setBuildingType] = useState(BUILDING_TYPES[2]);
  const [userQuestion, setUserQuestion] = useState('');
  const [images, setImages] = useState<File[]>([]);
  const [pdfFile, setPdfFile] = useState<File | null>(null);

  // Step 2 Data (Intake Result)
  const [intakeResult, setIntakeResult] = useState<IntakeResponse | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});

  // Step 3 Data (Final Estimate)
  const [estimate, setEstimate] = useState<EstimateResponse | null>(null);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const newFiles = Array.from(e.target.files);
      if (images.length + newFiles.length > 5) {
        setError('Maximum 5 images allowed.');
        return;
      }
      setImages([...images, ...newFiles]);
      setError(null);
    }
  };

  const removeImage = (index: number) => {
    setImages(images.filter((_, i) => i !== index));
  };

  const startAnalysis = async () => {
    if (images.length === 0) {
      setError('Please upload at least one site photo.');
      return;
    }

    setLoading(true);
    setError(null);

    const formData = new FormData();
    images.forEach((img) => formData.append('images', img));
    formData.append('building_type', buildingType);
    formData.append('user_question', userQuestion);
    if (pdfFile) formData.append('pdf', pdfFile);

    try {
      const res = await axios.post<IntakeResponse>(`${BACKEND_URL}/intake`, formData);
      setIntakeResult(res.data);
      
      // Initialize default answers
      const initialAnswers: Record<string, string> = {};
      res.data.questionnaire.forEach((q) => {
        initialAnswers[q.id] = '';
      });
      setAnswers(initialAnswers);
      
      setStep(2);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Analysis failed. Check backend connection.');
    } finally {
      setLoading(false);
    }
  };

  const generateEstimate = async () => {
    if (!intakeResult) return;
    setLoading(true);
    setError(null);

    try {
      const res = await axios.post<EstimateResponse>(`${BACKEND_URL}/estimate/visual`, {
        building_type: buildingType,
        user_question: userQuestion,
        findings: intakeResult.findings,
        pdf_scope_summary: intakeResult.pdf_scope_summary,
        questionnaire_answers: answers
      });
      setEstimate(res.data);
      setStep(3);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Estimation failed.');
    } finally {
      setLoading(false);
    }
  };

  const downloadCSV = () => {
    if (!estimate) return;
    const headers = ['Item', 'Quantity', 'Unit', 'Unit Price (AUD)', 'Total Price (AUD)', 'Notes'];
    const rows = estimate.items.map(item => [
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
      ['', '', '', 'Total Estimate', estimate.total_estimate, ''].join(','),
    ].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `WSRG_Visual_Estimate_${estimate.project_name.replace(/\s+/g, '_')}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const resetWizard = () => {
    setStep(1);
    setImages([]);
    setPdfFile(null);
    setIntakeResult(null);
    setEstimate(null);
    setError(null);
    setUserQuestion('');
  };

  // ── Step Indicators ────────────────────────────────────────────────────────
  const StepIndicator = () => (
    <div className="flex items-center justify-center gap-4 mb-16">
      {[1, 2, 3].map((s) => (
        <div key={s} className="flex items-center gap-4">
          <div className={cn(
            "w-12 h-12 rounded-2xl flex items-center justify-center font-black transition-all duration-500",
            step === s ? "bg-primary text-white ring-4 ring-primary/20 scale-110 shadow-lg shadow-primary/30" : 
            step > s ? "bg-primary/10 text-primary border border-primary/20" : "bg-slate-50 text-slate-300 border border-slate-100"
          )}>
            {step > s ? <CheckCircle2 size={24} /> : s}
          </div>
          {s < 3 && <div className={cn("w-16 h-1 rounded-full", step > s ? "bg-primary/20" : "bg-slate-100")} />}
        </div>
      ))}
    </div>
  );

  // ── STEP 1: UPLOAD ─────────────────────────────────────────────────────────
  if (step === 1) {
    return (
      <div className="glass-card p-10 md:p-16 animate-in fade-in slide-in-from-bottom-6 duration-700">
        <StepIndicator />
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-16 text-left">
          <div className="space-y-10">
            <div>
              <h3 className="text-2xl font-black text-slate-900 flex items-center gap-4 mb-8">
                <Building2 className="text-primary" size={28} /> Site Context
              </h3>
              
              <div className="space-y-8">
                <div className="space-y-3">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Building Sector *</label>
                  <select 
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 font-bold text-slate-700 focus:ring-4 focus:ring-primary/10 focus:border-primary outline-none transition-all cursor-pointer shadow-sm"
                    value={buildingType} 
                    onChange={(e) => setBuildingType(e.target.value)}
                  >
                    {BUILDING_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>

                <div className="space-y-3">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Visual Focus / Notes</label>
                  <textarea 
                    rows={4}
                    placeholder="e.g. Inspect the spalling on the northern soffits..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 font-medium text-slate-600 focus:ring-4 focus:ring-primary/10 focus:border-primary outline-none transition-all shadow-sm leading-relaxed"
                    value={userQuestion}
                    onChange={(e) => setUserQuestion(e.target.value)}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-10">
            <div>
              <h3 className="text-2xl font-black text-slate-900 flex items-center gap-4 mb-8">
                <Camera className="text-primary" size={28} /> Inspection Assets
              </h3>
              
              <div className="space-y-8">
                <div className="border-2 border-dashed border-slate-200 rounded-[2rem] p-12 text-center bg-slate-50/30 hover:bg-slate-50 hover:border-primary/30 transition-all group cursor-pointer relative">
                  <input 
                    id="site-photos"
                    type="file" 
                    multiple 
                    accept="image/*" 
                    className="hidden" 
                    onChange={handleImageChange} 
                  />
                  <label htmlFor="site-photos" className="cursor-pointer block">
                    <UploadCloud className="mx-auto text-slate-300 group-hover:text-primary transition-all mb-6 group-hover:scale-110 duration-500" size={56} />
                    <p className="text-slate-900 font-black text-lg mb-1 tracking-tight">Upload Site Photos *</p>
                    <p className="text-slate-400 text-[10px] font-bold uppercase tracking-[0.2em]">Max 5 High-Res Images</p>
                  </label>
                </div>

                {images.length > 0 && (
                  <div className="grid grid-cols-5 gap-4">
                    {images.map((img, i) => (
                      <div key={i} className="relative aspect-square rounded-2xl overflow-hidden border-2 border-white shadow-xl group ring-1 ring-slate-100">
                        <img src={URL.createObjectURL(img)} className="w-full h-full object-cover" />
                        <button 
                          onClick={() => removeImage(i)}
                          className="absolute inset-0 bg-slate-950/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-3">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Combined Scope PDF (Optional)</label>
                  <label className="flex items-center gap-4 p-4 bg-white border border-slate-200 rounded-2xl cursor-pointer hover:border-primary/20 hover:shadow-lg transition-all group">
                    <div className="w-10 h-10 bg-slate-50 rounded-xl flex items-center justify-center text-slate-400 group-hover:text-primary group-hover:bg-primary/5 transition-all">
                      <FileText size={20} />
                    </div>
                    <span className="text-sm font-bold text-slate-600 truncate flex-1">
                       {pdfFile ? pdfFile.name : 'Attach architectural brief...'}
                    </span>
                    <input type="file" accept=".pdf" className="hidden" onChange={e => setPdfFile(e.target.files?.[0] || null)} />
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>

        {error && (
          <div className="mt-12 p-6 bg-red-50 border border-red-100 rounded-2xl text-red-600 flex items-center gap-4 text-sm font-bold tracking-tight animate-in fade-in slide-in-from-top-2">
            <AlertCircle size={22} /> {error}
          </div>
        )}

        <div className="mt-16 pt-10 border-t border-slate-100 flex justify-end">
          <button 
            className="btn-primary gap-3 min-w-[240px] py-4 text-base" 
            onClick={startAnalysis} 
            disabled={loading || images.length === 0 || !buildingType}
          >
            {loading ? <><span className="loading-spinner"></span>Intake Pipeline...</> : <><Zap size={20} /> Launch AI Analysis</>}
          </button>
        </div>
      </div>
    );
  }

  // ── STEP 2: FINDINGS & QUESTIONS ──────────────────────────────────────────
  if (step === 2 && intakeResult) {
    const findingCount = intakeResult.findings.length;
    return (
      <div className="glass-card p-10 md:p-16 animate-in fade-in slide-in-from-bottom-6 duration-700 text-left">
        <StepIndicator />
        
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-16">
          <div className="lg:col-span-2 space-y-10">
            <div className="flex items-center justify-between">
              <h3 className="text-3xl font-black text-slate-950 flex items-center gap-4 tracking-tighter">
                <FileSearch className="text-primary" size={32} /> Visual Audit
              </h3>
              <div className="px-4 py-2 bg-emerald-50 text-emerald-700 text-[10px] font-black uppercase tracking-[0.2em] rounded-full border border-emerald-100 flex items-center gap-2 shadow-sm">
                <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
                {findingCount} Anomalies Detected
              </div>
            </div>

            <div className="grid gap-6">
              {intakeResult.findings.map((f, i) => (
                <div key={i} className="group bg-white border border-slate-200 rounded-[2rem] p-8 hover:shadow-2xl hover:shadow-slate-200 transition-all duration-500 hover:-translate-y-1">
                  <div className="flex justify-between items-start mb-6">
                    <div className="space-y-2">
                      <span className={cn(
                        "text-[9px] font-black uppercase tracking-[0.25em] px-3 py-1.5 rounded-lg inline-block",
                        SEVERITY_BADGE_CLASSES[f.severity] || "bg-slate-100 text-slate-600"
                      )}>
                        {f.severity} Priority
                      </span>
                      <h4 className="text-xl font-black text-slate-900 leading-tight tracking-tight">{f.defect}</h4>
                    </div>
                    <div className="text-right">
                       <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Service Category</p>
                       <p className="text-xs font-black text-primary bg-primary/5 px-3 py-1.5 rounded-lg border border-primary/10 inline-block">{f.taxonomy_match}</p>
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-6 text-sm bg-slate-50/50 p-6 rounded-2xl border border-slate-100/50">
                    <div>
                      <p className="text-slate-400 font-black uppercase text-[9px] mb-1.5 tracking-widest">Identified Location</p>
                      <p className="text-slate-700 font-bold">{f.location}</p>
                    </div>
                    <div>
                      <p className="text-slate-400 font-black uppercase text-[9px] mb-1.5 tracking-widest">Visual Quantity</p>
                      <p className="text-slate-700 font-bold">{f.estimated_qty || 'Inferred...'}</p>
                    </div>
                  </div>
                  {f.notes && (
                    <div className="mt-6 flex gap-4 items-start bg-slate-50/30 p-5 rounded-2xl border border-dashed border-slate-200">
                      <AlertCircle size={16} className="text-slate-300 mt-1 flex-shrink-0" />
                      <p className="text-sm text-slate-500 italic leading-relaxed font-medium">
                        {f.notes}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-10">
            <h3 className="text-2xl font-black text-slate-950 flex items-center gap-4 tracking-tighter">
              <ClipboardCheck className="text-primary" size={32} /> Estimator Input
            </h3>
            <div className="bg-slate-50/50 backdrop-blur-sm rounded-[2rem] p-8 border border-slate-200 space-y-8 shadow-inner">
              <p className="text-[10px] text-slate-400 font-black leading-relaxed uppercase tracking-[0.2em]">
                Refining cost parameters
              </p>
              
              {intakeResult.questionnaire.map((q) => (
                <div key={q.id} className="space-y-3">
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-2">
                    {q.question}
                  </label>
                  {q.type === 'select' ? (
                    <select 
                      className="w-full bg-white border border-slate-200 rounded-2xl px-5 py-3.5 text-sm font-bold text-slate-700 outline-none focus:ring-4 focus:ring-primary/10 focus:border-primary transition-all shadow-sm cursor-pointer"
                      value={answers[q.id]} 
                      onChange={(e) => setAnswers({...answers, [q.id]: e.target.value})}
                    >
                      <option value="">Select Option</option>
                      {q.options?.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  ) : (
                    <input 
                      type={q.type}
                      className="w-full bg-white border border-slate-200 rounded-2xl px-5 py-3.5 text-sm font-bold text-slate-700 outline-none focus:ring-4 focus:ring-primary/10 focus:border-primary transition-all shadow-sm"
                      placeholder={q.type === 'number' ? 'Enter numerical value' : 'Detailed description...'}
                      value={answers[q.id]}
                      onChange={(e) => setAnswers({...answers, [q.id]: e.target.value})}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-16 pt-10 border-t border-slate-100 flex justify-between items-center">
          <button className="text-slate-400 hover:text-slate-600 font-black uppercase text-[10px] tracking-[0.2em] flex items-center gap-2 transition-colors px-6 py-2" onClick={() => setStep(1)}>
            <ArrowLeft size={16} /> Previous Step
          </button>
          <button 
            className="btn-primary gap-3 min-w-[240px] py-4 text-base bg-slate-900 shadow-slate-900/10 hover:bg-slate-950 text-white border-none" 
            onClick={generateEstimate}
            disabled={loading}
          >
            {loading ? <><span className="loading-spinner"></span>Refining Data...</> : <><Clock size={20} /> Compile Estimate</>}
          </button>
        </div>
      </div>
    );
  }

  // ── STEP 3: RESULTS ────────────────────────────────────────────────────────
  if (step === 3 && estimate) {
    return (
      <div className="space-y-12 animate-in fade-in slide-in-from-bottom-6 duration-700 text-left pb-20">
        <div className="glass-card p-12 md:p-20 text-center relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 rounded-full blur-3xl -mr-32 -mt-32" />
          <div className="absolute bottom-0 left-0 w-64 h-64 bg-primary/5 rounded-full blur-3xl -ml-32 -mb-32" />
          
          <StepIndicator />
          <div className="w-20 h-20 bg-emerald-50 text-emerald-500 rounded-[2.5rem] flex items-center justify-center mx-auto mb-10 border border-emerald-100 shadow-xl shadow-emerald-500/10">
             <CheckCircle2 size={40} />
          </div>
          <h2 className="text-4xl md:text-6xl font-black text-slate-950 mb-4 tracking-tighter">Analysis Complete</h2>
          <p className="text-slate-500 max-w-lg mx-auto mb-16 text-lg font-medium leading-relaxed">
             Proprietary commercial costing generated with vision-grounded Sydney benchmark rates.
          </p>
          
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 max-w-5xl mx-auto mb-16">
             <div className="bg-slate-50 p-8 rounded-3xl border border-slate-100 shadow-sm">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">Primary Sector</p>
                <p className="text-base font-black text-slate-800">{buildingType}</p>
             </div>
             <div className="bg-slate-50 p-8 rounded-3xl border border-slate-100 shadow-sm">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">Scope Scope</p>
                <p className="text-base font-black text-slate-800">{intakeResult?.findings.length} Anomalies</p>
             </div>
             <div className="bg-white p-8 rounded-3xl border-2 border-primary/10 lg:col-span-2 shadow-2xl shadow-primary/10 ring-4 ring-primary/5">
                <p className="text-[10px] font-black text-primary/60 uppercase tracking-[0.3em] mb-2">Project Estimate (AUD)</p>
                <p className="text-4xl font-black text-primary tracking-tighter leading-none">${estimate.total_estimate.toLocaleString()}</p>
             </div>
          </div>

          <div className="flex flex-col sm:flex-row justify-center gap-6 relative z-10">
            <button className="btn-secondary gap-3 px-12 py-4" onClick={resetWizard}>
              <ArrowLeft size={20} /> New Site Audit
            </button>
            <button className="btn-primary gap-3 px-16 py-4 bg-primary shadow-primary/30 text-white border-none" onClick={downloadCSV}>
              <Download size={20} /> Download CSV Report
            </button>
          </div>
        </div>

        <div className="glass-card overflow-hidden border-slate-200/30">
          <div className="p-10 md:p-12 border-b border-slate-100 flex items-center justify-between bg-slate-50/30">
             <h3 className="text-2xl font-black text-slate-950 tracking-tight">Commercial Breakdown</h3>
             <div className="text-[10px] font-black text-slate-400 uppercase tracking-[0.3em]">Sydney Benchmarks · Q2 2026</div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-white">
                  <th className="px-10 py-7 text-left text-[10px] font-black text-slate-400 uppercase tracking-[0.25em] border-b border-slate-100">Service Line Item</th>
                  <th className="px-6 py-7 text-center text-[10px] font-black text-slate-400 uppercase tracking-[0.25em] border-b border-slate-100">Qty</th>
                  <th className="px-6 py-7 text-center text-[10px] font-black text-slate-400 uppercase tracking-[0.25em] border-b border-slate-100">Unit</th>
                  <th className="px-6 py-7 text-right text-[10px] font-black text-slate-400 uppercase tracking-[0.25em] border-b border-slate-100">Rate</th>
                  <th className="px-10 py-7 text-right text-[10px] font-black text-slate-400 uppercase tracking-[0.25em] border-b border-slate-100">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white/40">
                {estimate.items.map((item, index) => (
                  <tr key={index} className="hover:bg-slate-50/80 transition-colors group">
                    <td className="px-10 py-10">
                      <div className="font-black text-slate-900 group-hover:text-primary transition-colors text-lg tracking-tight">{item.item}</div>
                      {item.notes && <div className="mt-3 text-[12px] text-slate-400 font-medium leading-relaxed bg-slate-50/50 p-3 rounded-xl border border-slate-100/50 italic">{item.notes}</div>}
                    </td>
                    <td className="px-6 py-10 text-center text-slate-950 font-black text-base">{item.quantity}</td>
                    <td className="px-6 py-10 text-center text-slate-400 text-[10px] font-black uppercase tracking-widest">{item.unit}</td>
                    <td className="px-6 py-10 text-right text-slate-600 font-bold">${item.unit_price.toLocaleString()}</td>
                    <td className="px-10 py-10 text-right font-black text-slate-950 text-xl tracking-tight">${item.total_price.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-950 text-white">
                   <td colSpan={4} className="px-10 py-12 text-right text-slate-400 uppercase tracking-[0.4em] text-[10px] font-black">Contract Value (Excl. GST)</td>
                   <td className="px-10 py-12 text-right text-4xl font-black tracking-tighter">${estimate.total_estimate.toLocaleString()}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
