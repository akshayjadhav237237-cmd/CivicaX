import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import { Mail, Lock, UserRound, HardHat, Wrench, Building2, ShieldCheck, Loader2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../stores/authStore';
import { AuthShell, Field, SubmitButton, FormAlert, Divider } from '../components/auth/AuthShell';

const ROLE_ICON = { citizen: UserRound, responder: HardHat, department_op: Wrench, government: Building2, admin: ShieldCheck };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage() {
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [demoBusy, setDemoBusy] = useState(null);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);

  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const dest = location.state?.from?.pathname && location.state.from.pathname !== '/login' ? location.state.from.pathname : '/dashboard';

  useEffect(() => { if (isAuthenticated) navigate(dest, { replace: true }); }, [isAuthenticated, navigate, dest]);
  useEffect(() => { emailRef.current?.focus(); }, []);

  const update = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }));
    if (formError) setFormError('');
  };

  const finish = (result) => {
    if (result.success) {
      toast.success(`Welcome${result.user?.name ? `, ${result.user.name.split(' ')[0]}` : ' back'}${result.offline ? ' — offline demo mode' : ''}`, { id: 'login' });
      navigate(dest, { replace: true });
      return;
    }
    if (result.field === 'email' || result.field === 'password') {
      setErrors({ [result.field]: result.error });
      (result.field === 'email' ? emailRef : passwordRef).current?.focus();
    } else {
      setFormError(result.error || 'Sign-in failed. Please try again.');
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!EMAIL_RE.test(form.email.trim())) next.email = 'Enter a valid email address';
    if (!form.password) next.password = 'Enter your password';
    setErrors(next);
    setFormError('');
    if (Object.keys(next).length) {
      (next.email ? emailRef : passwordRef).current?.focus();
      return;
    }
    setSubmitting(true);
    try {
      finish(await login(form.email.trim(), form.password));
    } finally {
      setSubmitting(false);
    }
  };

  const demo = async (acc) => {
    setDemoBusy(acc.role);
    setErrors({});
    setFormError('');
    setForm({ email: acc.email, password: DEMO_PASSWORD });
    try {
      finish(await login(acc.email, DEMO_PASSWORD));
    } finally {
      setDemoBusy(null);
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to see live risk for your area and respond to alerts."
      footer={<>New to CivicaX? <Link to="/register" className="font-medium text-white hover:text-azure-300">Create an account</Link></>}
    >
      <FormAlert>{formError}</FormAlert>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field ref={emailRef} label="Email" icon={Mail} type="email" autoComplete="email" inputMode="email" placeholder="you@example.com"
          value={form.email} onChange={update('email')} error={errors.email} disabled={submitting} />
        <Field ref={passwordRef} label="Password" icon={Lock} type="password" autoComplete="current-password" placeholder="Your password"
          value={form.password} onChange={update('password')} error={errors.password} disabled={submitting}
          right={<Link to="/forgot-password" className="text-[12.5px] text-slate-400 hover:text-white">Forgot password?</Link>} />
        <div className="pt-2"><SubmitButton loading={submitting} loadingText="Signing in…">Sign in</SubmitButton></div>
      </form>

      <Divider>or explore a demo role</Divider>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {DEMO_ACCOUNTS.map((acc, i) => {
          const Icon = ROLE_ICON[acc.role] || UserRound;
          return (
            <motion.button
              key={acc.role} type="button" onClick={() => demo(acc)} disabled={!!demoBusy || submitting}
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 + i * 0.05 }}
              className="group flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-2.5 text-left text-[13px] text-slate-300 transition-colors hover:border-white/20 hover:bg-white/[0.05] hover:text-white disabled:opacity-60"
              title={`Sign in as ${acc.name}`}
            >
              {demoBusy === acc.role ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Icon className="h-3.5 w-3.5 text-slate-500 group-hover:text-azure-400" />}
              {acc.label}
            </motion.button>
          );
        })}
      </div>
      <p className="mt-3 text-[12px] text-slate-400">Demo accounts share the password <span className="font-mono text-slate-300">{DEMO_PASSWORD}</span>.</p>
    </AuthShell>
  );
}

export default LoginPage;
