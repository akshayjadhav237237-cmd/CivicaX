/**
 * Shared layout and form primitives for the sign-in / sign-up / password pages.
 * Split screen: a living contour-map panel on the left, the form on the right.
 */
import { forwardRef, useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { AlertCircle, Eye, EyeOff, Loader2, ArrowLeft, Check } from 'lucide-react';
import { Logo } from '../brand/Logo';
import { LanguageToggle } from '../ui/LanguageToggle';
import { useLiveRisk, timeAgo } from '../landing/useLiveRisk';
import { LEVEL_STYLE, finePointer } from '../landing/interactive';

function ContourPanel() {
  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const sx = useSpring(mx, { stiffness: 60, damping: 20 });
  const sy = useSpring(my, { stiffness: 60, damping: 20 });
  const tx = useTransform(sx, [0, 1], [-18, 18]);
  const ty = useTransform(sy, [0, 1], [-12, 12]);
  const glow = useTransform([sx, sy], ([x, y]) => `radial-gradient(420px circle at ${x * 100}% ${y * 100}%, rgba(76,141,255,0.20), transparent 65%)`);
  const { data } = useLiveRisk(120000);
  const lvl = data ? LEVEL_STYLE[data.level] || LEVEL_STYLE.green : null;

  const paths = useMemo(() => Array.from({ length: 22 }, (_, i) => {
    const y = 40 + i * 34;
    const a = 18 + (i % 5) * 6;
    return `M-40 ${y} C 120 ${y - a}, 220 ${y + a * 1.4}, 360 ${y - a * 0.4} S 600 ${y + a}, 760 ${y - a * 0.8}`;
  }), []);

  return (
    <div
      className="relative hidden overflow-hidden border-r border-white/[0.06] bg-[#05080f] lg:block"
      onPointerMove={(e) => {
        if (!finePointer()) return;
        const r = e.currentTarget.getBoundingClientRect();
        mx.set((e.clientX - r.left) / r.width);
        my.set((e.clientY - r.top) / r.height);
      }}
    >
      <motion.div aria-hidden className="absolute inset-0" style={{ background: glow }} />
      <motion.svg aria-hidden viewBox="0 0 720 800" preserveAspectRatio="xMidYMid slice" className="absolute inset-[-40px] h-[calc(100%+80px)] w-[calc(100%+80px)]" style={{ x: tx, y: ty }}>
        {paths.map((d, i) => (
          <motion.path key={i} d={d} fill="none" stroke={i === 11 ? 'rgba(76,141,255,0.9)' : 'rgba(122,174,255,0.16)'} strokeWidth={i === 11 ? 2 : 1}
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 2.2, delay: i * 0.04, ease: 'easeInOut' }} />
        ))}
        <motion.circle r="5" cx={-40} cy={414} fill="#2EE6C5" initial={{ opacity: 0, cx: -40, cy: 414 }} animate={{ opacity: [0, 1, 1, 0], cx: [-40, 760], cy: [414, 392] }} transition={{ duration: 7, repeat: Infinity, ease: 'linear' }} />
      </motion.svg>
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,8,15,0.6),transparent_30%,transparent_60%,rgba(5,8,15,0.95))]" />

      <div className="relative flex h-full flex-col justify-between p-10 xl:p-14">
        <Link to="/" aria-label="CivicaX home" className="text-white"><Logo /></Link>
        <div>
          <p className="max-w-[440px] text-[clamp(1.8rem,2.6vw,2.6rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-white">
            Street-level flood warnings for the <span className="font-serif-accent text-azure-300">Mandakini</span> valley.
          </p>
          <ul className="mt-8 space-y-3 text-[14.5px] text-slate-400">
            {['Alerts for the exact street you are on', 'Live river load and flood-wave arrival times', 'SOS, safe routes and civic reports in one place'].map((t) => (
              <li key={t} className="flex items-center gap-3"><span className="grid h-5 w-5 place-items-center rounded-full bg-azure-500/15"><Check className="h-3 w-3 text-azure-400" /></span>{t}</li>
            ))}
          </ul>
          {data && lvl && (
            <div className="mt-10 inline-flex items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-[12.5px] text-slate-400">
              <span className="h-2 w-2 rounded-full" style={{ background: data.status === 'insufficient_data' ? '#94A3B8' : lvl.color }} />
              Basin now: <span className="text-slate-200">{lvl.label}</span> · {timeAgo(data.computedAt)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AuthShell({ title, subtitle, children, footer, back = { to: '/', label: 'Home' } }) {
  return (
    <div className="dark cx-native grid min-h-[100svh] bg-[#04060c] font-sans text-slate-200 antialiased lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <ContourPanel />
      <div className="relative flex min-h-[100svh] flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Link to={back.to} className="inline-flex items-center gap-1.5 rounded-full px-2 py-1.5 text-[13.5px] text-slate-400 transition-colors hover:text-white">
            <ArrowLeft className="h-4 w-4" />{back.label}
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/" className="text-white lg:hidden" aria-label="CivicaX home"><Logo /></Link>
            <LanguageToggle className="text-slate-400 hover:bg-white/[0.06] hover:text-white" />
          </div>
        </div>
        <main className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center py-10">
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
            <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.025em] text-white">{title}</h1>
            {subtitle && <p className="mt-2 text-[15px] leading-relaxed text-slate-400">{subtitle}</p>}
            <div className="mt-8">{children}</div>
          </motion.div>
        </main>
        {footer && <div className="mx-auto w-full max-w-[420px] pb-2 text-center text-[14px] text-slate-500">{footer}</div>}
      </div>
    </div>
  );
}

export const Field = forwardRef(function Field({ label, icon: Icon, error, hint, type = 'text', className = '', right, ...props }, ref) {
  const id = useId();
  const [show, setShow] = useState(false);
  const isPassword = type === 'password';
  return (
    <div className={className}>
      <div className="mb-1.5 flex items-baseline justify-between">
        <label htmlFor={id} className="text-[13px] font-medium text-slate-300">{label}</label>
        {right}
      </div>
      <div className={`group relative flex items-center rounded-xl border bg-white/[0.03] transition-[border-color,box-shadow,background-color] focus-within:bg-white/[0.05] ${
        error ? 'border-red-500/60 focus-within:shadow-[0_0_0_4px_rgba(239,68,68,0.15)]' : 'border-white/10 hover:border-white/20 focus-within:border-azure-500 focus-within:shadow-[0_0_0_4px_rgba(76,141,255,0.18)]'
      }`}>
        {Icon && <Icon className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-500 transition-colors group-focus-within:text-azure-400" />}
        <input
          ref={ref}
          id={id}
          type={isPassword && show ? 'text' : type}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
          className={`h-12 w-full rounded-xl border-0 bg-transparent text-[15px] text-white shadow-none outline-none focus:shadow-none placeholder:text-slate-600 disabled:opacity-60 ${Icon ? 'pl-10' : 'pl-4'} ${isPassword ? 'pr-11' : 'pr-4'}`}
          {...props}
        />
        {isPassword && (
          <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-white/5 hover:text-slate-200" aria-label={show ? 'Hide password' : 'Show password'}>
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
      </div>
      <AnimatePresence initial={false}>
        {error ? (
          <motion.p key="e" id={`${id}-err`} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mt-1.5 text-[12.5px] text-red-400">{error}</motion.p>
        ) : hint ? (
          <p id={`${id}-hint`} className="mt-1.5 text-[12.5px] text-slate-500">{hint}</p>
        ) : null}
      </AnimatePresence>
    </div>
  );
});

export function SubmitButton({ loading, children, loadingText = 'Please wait…', ...props }) {
  return (
    <button
      type="submit" disabled={loading}
      className="relative inline-flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-white text-[15px] font-medium text-[#04060c] transition-[background-color,transform] hover:bg-azure-300 active:scale-[0.99] disabled:cursor-wait disabled:opacity-80"
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {loading ? loadingText : children}
    </button>
  );
}

export function FormAlert({ children, tone = 'error' }) {
  const tones = {
    error: 'border-red-500/30 bg-red-500/10 text-red-300',
    info: 'border-azure-500/30 bg-azure-500/10 text-azure-300',
    success: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  };
  return (
    <AnimatePresence>
      {children && (
        <motion.div role="alert" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
          className={`mb-5 flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[13.5px] leading-snug ${tones[tone]}`}>
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Password rules mirror the server (8+ chars, a letter and a number). */
export function passwordChecks(pw = '') {
  return [
    { ok: pw.length >= 8, label: '8+ characters' },
    { ok: /[A-Za-z]/.test(pw), label: 'a letter' },
    { ok: /[0-9]/.test(pw), label: 'a number' },
  ];
}

export function passwordScore(pw = '') {
  if (!pw) return 0;
  let s = passwordChecks(pw).filter((c) => c.ok).length; // 0..3
  if (pw.length >= 12) s += 1;
  if (/[^A-Za-z0-9]/.test(pw) || (/[a-z]/.test(pw) && /[A-Z]/.test(pw))) s += 1;
  return Math.min(4, Math.max(1, s - 1));
}

export function PasswordStrength({ password }) {
  const score = passwordScore(password);
  const checks = passwordChecks(password);
  const colors = ['#334155', '#EF4444', '#F97316', '#EAB308', '#22C55E'];
  const labels = ['', 'Weak', 'Fair', 'Good', 'Strong'];
  return (
    <div className="mt-2.5" aria-live="polite">
      <div className="flex gap-1.5">
        {[1, 2, 3, 4].map((i) => (
          <motion.div key={i} className="h-1 flex-1 rounded-full" animate={{ backgroundColor: score >= i ? colors[score] : 'rgba(255,255,255,0.08)' }} />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
        {checks.map((c) => (
          <span key={c.label} className={`flex items-center gap-1 transition-colors ${c.ok ? 'text-emerald-400' : 'text-slate-500'}`}>
            <Check className={`h-3 w-3 ${c.ok ? 'opacity-100' : 'opacity-30'}`} />{c.label}
          </span>
        ))}
        {password && <span className="ml-auto" style={{ color: colors[score] }}>{labels[score]}</span>}
      </div>
    </div>
  );
}

export function Divider({ children }) {
  return (
    <div className="my-7 flex items-center gap-3 text-[11.5px] uppercase tracking-[0.14em] text-slate-600">
      <span className="h-px flex-1 bg-white/[0.07]" />{children}<span className="h-px flex-1 bg-white/[0.07]" />
    </div>
  );
}
