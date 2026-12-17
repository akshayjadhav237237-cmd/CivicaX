import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Mail, MailCheck, ExternalLink } from 'lucide-react';
import api from '../services/api';
import { AuthShell, Field, SubmitButton, FormAlert } from '../components/auth/AuthShell';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!EMAIL_RE.test(email.trim())) { setError('Enter a valid email address'); return; }
    setSubmitting(true);
    try {
      const res = await api.post('/auth/forgot-password', { email: email.trim().toLowerCase() });
      setPreviewUrl(res.data?.previewUrl || null);
      setSent(true);
    } catch (err) {
      const data = err.response?.data;
      if (data?.field === 'email') setError(data.error);
      else setFormError(data?.error || 'Cannot reach the CivicaX server. Check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (sent) {
    return (
      <AuthShell title="Check your inbox" back={{ to: '/login', label: 'Sign in' }}
        footer={<>Remembered it? <Link to="/login" className="font-medium text-white hover:text-azure-300">Back to sign in</Link></>}>
        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="mb-6 grid h-14 w-14 place-items-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10">
          <MailCheck className="h-6 w-6 text-emerald-400" />
        </motion.div>
        <p className="text-[15px] leading-relaxed text-slate-400">
          If an account exists for <span className="text-white">{email.trim()}</span>, a reset link is on its way. It expires in one hour.
        </p>
        {previewUrl && (
          <a href={previewUrl} target="_blank" rel="noreferrer" className="mt-6 inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-[13.5px] text-azure-300 hover:bg-white/[0.04]">
            Open test email (development) <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
        <button type="button" onClick={() => { setSent(false); setPreviewUrl(null); }} className="mt-8 block text-[13.5px] text-slate-400 hover:text-white">Use a different email</button>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Reset your password" subtitle="Enter the email you signed up with and we’ll send you a reset link."
      back={{ to: '/login', label: 'Sign in' }}
      footer={<>Remembered it? <Link to="/login" className="font-medium text-white hover:text-azure-300">Back to sign in</Link></>}>
      <FormAlert>{formError}</FormAlert>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Email" icon={Mail} type="email" autoComplete="email" inputMode="email" placeholder="you@example.com" autoFocus
          value={email} onChange={(e) => { setEmail(e.target.value); setError(''); setFormError(''); }} error={error} disabled={submitting} />
        <div className="pt-2"><SubmitButton loading={submitting} loadingText="Sending…">Send reset link</SubmitButton></div>
      </form>
    </AuthShell>
  );
}

export default ForgotPasswordPage;
