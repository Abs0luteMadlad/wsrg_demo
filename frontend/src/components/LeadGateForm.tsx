import { useState } from 'react';
import axios from 'axios';
import { UserCircle2, AlertCircle } from 'lucide-react';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8000';

const ROLES = [
  'Project Manager',
  'Quantity Surveyor',
  'Builder / Contractor',
  'Engineer',
  'Architect',
  'Other',
];

interface LeadGateFormProps {
  onSuccess: () => void;
}

interface FormState {
  name: string;
  email: string;
  company: string;
  phone: string;
  role: string;
  consent: boolean;
}

interface FormErrors {
  name?: string;
  email?: string;
  company?: string;
  role?: string;
}

function validate(form: FormState): FormErrors {
  const errors: FormErrors = {};
  if (!form.name.trim()) errors.name = 'Name is required.';
  if (!form.email.trim()) {
    errors.email = 'Email is required.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
    errors.email = 'Enter a valid email address.';
  }
  if (!form.company.trim()) errors.company = 'Company is required.';
  if (!form.role) errors.role = 'Please select your role.';
  return errors;
}

const inputClass =
  'w-full px-4 py-3 rounded-2xl border border-slate-200 bg-white/60 text-slate-900 text-sm font-medium placeholder-slate-300 focus:outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/10 transition-all';

const labelClass =
  'block text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2';

export default function LeadGateForm({ onSuccess }: LeadGateFormProps) {
  const [form, setForm] = useState<FormState>({
    name: '',
    email: '',
    company: '',
    phone: '',
    role: '',
    consent: false,
  });
  const [touched, setTouched] = useState<Partial<Record<keyof FormState, boolean>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const errors = validate(form);
  const isValid = Object.keys(errors).length === 0 && form.consent;

  const set =
    (field: keyof FormState) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const value =
        e.target.type === 'checkbox'
          ? (e.target as HTMLInputElement).checked
          : e.target.value;
      setForm((prev) => ({ ...prev, [field]: value }));
    };

  const blur = (field: keyof FormState) => () =>
    setTouched((prev) => ({ ...prev, [field]: true }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ name: true, email: true, company: true, role: true });
    if (!isValid) return;

    setSubmitting(true);
    setServerError(null);

    try {
      await axios.post(`${BACKEND_URL}/leads`, form);
    } catch (err) {
      console.error('Lead capture failed:', err);
      setServerError('Could not save your details — you can still continue.');
    } finally {
      setSubmitting(false);
      localStorage.setItem('wsrg_lead_submitted', 'true');
      onSuccess();
    }
  };

  return (
    <div className="animate-in fade-in slide-in-from-bottom-6 duration-700">
      <section className="glass-card p-10 md:p-16 max-w-xl mx-auto">
        <div className="w-20 h-20 bg-primary/5 rounded-[2.5rem] flex items-center justify-center mx-auto mb-8 text-primary border border-primary/10">
          <UserCircle2 size={36} />
        </div>
        <h3 className="text-2xl font-black text-slate-900 mb-2 text-center">
          Unlock Visual AI
        </h3>
        <p className="text-slate-500 mb-10 text-center max-w-sm mx-auto font-medium text-sm leading-relaxed">
          Enter your details for free access to AI-powered defect analysis and
          cost estimation.
        </p>

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          {/* Name */}
          <div>
            <label className={labelClass}>
              Full Name <span className="text-accent-magenta">*</span>
            </label>
            <input
              type="text"
              value={form.name}
              onChange={set('name')}
              onBlur={blur('name')}
              placeholder="Jane Smith"
              className={inputClass}
            />
            {touched.name && errors.name && (
              <p className="mt-1.5 text-xs text-red-500 font-bold">{errors.name}</p>
            )}
          </div>

          {/* Email */}
          <div>
            <label className={labelClass}>
              Personal Email <span className="text-accent-magenta">*</span>
            </label>
            <input
              type="email"
              value={form.email}
              onChange={set('email')}
              onBlur={blur('email')}
              placeholder="jane@email.com"
              className={inputClass}
            />
            {touched.email && errors.email && (
              <p className="mt-1.5 text-xs text-red-500 font-bold">{errors.email}</p>
            )}
          </div>

          {/* Company */}
          <div>
            <label className={labelClass}>
              Company / Organisation <span className="text-accent-magenta">*</span>
            </label>
            <input
              type="text"
              value={form.company}
              onChange={set('company')}
              onBlur={blur('company')}
              placeholder="Acme Construction"
              className={inputClass}
            />
            {touched.company && errors.company && (
              <p className="mt-1.5 text-xs text-red-500 font-bold">{errors.company}</p>
            )}
          </div>

          {/* Phone */}
          <div>
            <label className={labelClass}>
              Phone{' '}
              <span className="text-slate-300 font-medium normal-case tracking-normal">
                (optional)
              </span>
            </label>
            <input
              type="tel"
              value={form.phone}
              onChange={set('phone')}
              placeholder="0400 000 000"
              className={inputClass}
            />
          </div>

          {/* Role */}
          <div>
            <label className={labelClass}>
              Your Role <span className="text-accent-magenta">*</span>
            </label>
            <select
              value={form.role}
              onChange={set('role')}
              onBlur={blur('role')}
              className={`${inputClass} appearance-none`}
            >
              <option value="">Select your role...</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            {touched.role && errors.role && (
              <p className="mt-1.5 text-xs text-red-500 font-bold">{errors.role}</p>
            )}
          </div>

          {/* Consent */}
          <div className="pt-2">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.consent}
                onChange={set('consent')}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary/20 cursor-pointer"
              />
              <span className="text-xs text-slate-500 font-medium leading-relaxed">
                I agree to receive updates, the WSRG weekly newsletter, and
                commercial communications from WS Remedial Group. You can
                unsubscribe at any time.
              </span>
            </label>
          </div>

          {serverError && (
            <div className="p-4 bg-amber-50 border border-amber-100 rounded-2xl text-amber-700 flex items-center gap-3">
              <AlertCircle size={16} />
              <span className="text-xs font-bold">{serverError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !isValid}
            className="btn-primary w-full py-4 text-base mt-2 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <span className="loading-spinner mr-3"></span>Saving details...
              </>
            ) : (
              'Get Free Access'
            )}
          </button>
        </form>
      </section>
    </div>
  );
}
