import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import { Lock, CheckCircle2, LinkIcon } from 'lucide-react';
import api from '../services/api';
import { AuthShell, Field, SubmitButton, FormAlert, PasswordStrength, passwordChecks } from '../components/auth/AuthShell';

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const navigate = useNavigate();

  if (!token) {
    return (
      <AuthShell title="This link is incomplete" back={{ to: '/login', label: 'Sign in' }}>
        <div className="mb-6 grid h-14 w-14 place-items-center rounded-2xl border border-amber-500/30 bg-amber-500/10"><LinkIcon className="h-6 w-6 text-amber-400" /></div>
        <p className="text-[15px] leading-relaxed text-slate-400">The reset link is missing its token. Open the link from your email again, or request a new one.</p>
        <Link to="/forgot-password" className="mt-8 inline-flex h-12 w-full items-center justify-center rounded-xl bg-white text-[15px] font-medium text-[#04060c] hover:bg-azure-300">Request a new link</Link>
      </AuthShell>
    );
  }

  if (done) {
    return (
      <AuthShell title="Password updated" back={{ to: '/login', label: 'Sign in' }}>
        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="mb-6 grid h-14 w-14 place-items-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10">
          <CheckCircle2 className="h-6 w-6 text-emerald-400" />
        </motion.div>
        <p className="text-[15px] leading-relaxed text-slate-400">You can now sign in with your new password.</p>
        <button type="button" onClick={() => navigate('/login')} className="mt-8 inline-flex h-12 w-full items-center justify-center rounded-xl bg-white text-[15px] font-medium text-[#04060c] hover:bg-azure-300">Continue to sign in</button>
      </AuthShell>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    setFormError('');
    const next = {};
    const failed = passwordChecks(password).filter((c) => !c.ok);
    if (failed.length) next.password = `Password needs ${failed.map((c) => c.label).join(', ')}`;
    if (confirm !== password) next.confirm = 'Passwords don’t match';
    setErrors(next);
    if (Object.keys(next).length) return;
    setSubmitting(true);
    try {
      await api.post('/auth/reset-password', { token, password });
      toast.success('Password updated');
      setDone(true);
    } catch (err) {
      const data = err.response?.data;
      if (data?.field === 'password') setErrors({ password: data.error });
      else if (data?.code === 'INVALID_TOKEN') setFormError(<>This reset link is invalid or has expired. <Link to="/forgot-password" className="underline">Request a new one</Link>.</>);
      else setFormError(data?.error || 'Cannot reach the CivicaX server. Check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="Choose a new password" subtitle="Use at least 8 characters with a letter and a number." back={{ to: '/login', label: 'Sign in' }}>
      <FormAlert>{formError}</FormAlert>
      <form onSubmit={submit} noValidate className="space-y-4">
        <div>
          <Field label="New password" icon={Lock} type="password" autoComplete="new-password" autoFocus value={password}
            onChange={(e) => { setPassword(e.target.value); setErrors((x) => ({ ...x, password: undefined })); }} error={errors.password} disabled={submitting} />
          <PasswordStrength password={password} />
        </div>
        <Field label="Confirm password" icon={Lock} type="password" autoComplete="new-password" value={confirm}
          onChange={(e) => { setConfirm(e.target.value); setErrors((x) => ({ ...x, confirm: undefined })); }} error={errors.confirm} disabled={submitting} />
        <div className="pt-2"><SubmitButton loading={submitting} loadingText="Saving…">Update password</SubmitButton></div>
      </form>
    </AuthShell>
  );
}

export default ResetPasswordPage;
