import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { User, Mail, Lock, MapPin, Phone, BadgeCheck, ChevronDown } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { AuthShell, Field, SubmitButton, FormAlert, PasswordStrength, passwordChecks } from '../components/auth/AuthShell';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOWNS = ['Kedarnath', 'Rambara', 'Gaurikund', 'Sonprayag', 'Guptkashi', 'Ukhimath', 'Rudraprayag', 'Dehradun'];

function validate(f) {
  const e = {};
  if (f.name.trim().length < 2) e.name = 'Name must be at least 2 characters';
  if (!EMAIL_RE.test(f.email.trim())) e.email = 'Enter a valid email address';
  const failed = passwordChecks(f.password).filter((c) => !c.ok);
  if (failed.length) e.password = `Password needs ${failed.map((c) => c.label).join(', ')}`;
  if (f.phone && !/^\+?[0-9\s-]{7,20}$/.test(f.phone.trim())) e.phone = 'Enter a valid phone number';
  return e;
}

export function RegisterPage() {
  const [form, setForm] = useState({ name: '', email: '', password: '', city: 'Kedarnath', phone: '', officialId: '' });
  const [official, setOfficial] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const refs = { name: useRef(null), email: useRef(null), password: useRef(null), phone: useRef(null), officialId: useRef(null) };

  const { register, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  useEffect(() => { if (isAuthenticated && !submitting) navigate('/dashboard', { replace: true }); }, [isAuthenticated, navigate, submitting]);
  useEffect(() => { refs.name.current?.focus(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const update = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }));
    if (formError) setFormError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    const v = validate(form);
    setErrors(v);
    setFormError('');
    const first = ['name', 'email', 'password', 'phone'].find((k) => v[k]);
    if (first) { refs[first].current?.focus(); return; }

    setSubmitting(true);
    try {
      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        city: form.city,
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
        ...(official && form.officialId.trim() ? { officialId: form.officialId.trim() } : {}),
      };
      const result = await register(payload);
      if (result.success) {
        const guest = result.user?.isGuest;
        toast.success(guest ? 'Signed in as a guest — the account database is offline, so this session is temporary.' : `Welcome to CivicaX, ${result.user?.name?.split(' ')[0] || 'friend'}!`, { duration: guest ? 6000 : 3000 });
        navigate('/dashboard', { replace: true });
        return;
      }
      if (result.field && refs[result.field]) {
        if (result.field === 'officialId') setOfficial(true);
        setErrors({ [result.field]: result.error });
        setTimeout(() => refs[result.field].current?.focus(), 50);
      } else {
        setFormError(result.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="Create your account"
      subtitle="Free for residents, pilgrims and responders in the valley."
      footer={<>Already have an account? <Link to="/login" className="font-medium text-white hover:text-azure-300">Sign in</Link></>}
    >
      <FormAlert>{formError}</FormAlert>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field ref={refs.name} label="Full name" icon={User} autoComplete="name" placeholder="Priya Rawat" value={form.name} onChange={update('name')} error={errors.name} disabled={submitting} />
        <Field ref={refs.email} label="Email" icon={Mail} type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" value={form.email} onChange={update('email')} error={errors.email} disabled={submitting} />
        <div>
          <Field ref={refs.password} label="Password" icon={Lock} type="password" autoComplete="new-password" placeholder="At least 8 characters" value={form.password} onChange={update('password')} error={errors.password} disabled={submitting} />
          <PasswordStrength password={form.password} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="reg-city" className="mb-1.5 block text-[13px] font-medium text-slate-300">Town</label>
            <div className="relative flex items-center rounded-xl border border-white/10 bg-white/[0.03] transition-colors hover:border-white/20 focus-within:border-azure-500 focus-within:shadow-[0_0_0_4px_rgba(76,141,255,0.18)]">
              <MapPin className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-500" />
              <select id="reg-city" value={form.city} onChange={update('city')} disabled={submitting}
                className="h-12 w-full appearance-none rounded-xl border-0 bg-transparent shadow-none focus:shadow-none pl-10 pr-9 text-[15px] text-white outline-none">
                {TOWNS.map((t) => <option key={t} value={t}>{t}</option>)}
                <option value="Other">Somewhere else</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-slate-500" />
            </div>
          </div>
          <Field ref={refs.phone} label="Phone (optional)" icon={Phone} type="tel" autoComplete="tel" inputMode="tel" placeholder="+91 98765 43210" value={form.phone} onChange={update('phone')} error={errors.phone} disabled={submitting} />
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02]">
          <button type="button" onClick={() => setOfficial((o) => !o)} aria-expanded={official}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
            <span className="flex items-center gap-2.5 text-[13.5px] text-slate-300"><BadgeCheck className="h-4 w-4 text-azure-400" />I’m a government official</span>
            <span className={`relative h-5 w-9 rounded-full transition-colors ${official ? 'bg-azure-500' : 'bg-white/10'}`}>
              <motion.span className="absolute top-0.5 h-4 w-4 rounded-full bg-white" animate={{ left: official ? 18 : 2 }} transition={{ type: 'spring', stiffness: 500, damping: 30 }} />
            </span>
          </button>
          <AnimatePresence initial={false}>
            {official && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <div className="px-4 pb-4">
                  <Field ref={refs.officialId} label="Official ID" placeholder="e.g. UK-RDP-2041" value={form.officialId} onChange={update('officialId')} error={errors.officialId}
                    hint="Verified against the district whitelist. Leave blank to join as a citizen." disabled={submitting} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="pt-2"><SubmitButton loading={submitting} loadingText="Creating account…">Create account</SubmitButton></div>
        <p className="text-center text-[12px] leading-relaxed text-slate-400">We only use your contact details to send flood and safety alerts.</p>
      </form>
    </AuthShell>
  );
}

export default RegisterPage;
