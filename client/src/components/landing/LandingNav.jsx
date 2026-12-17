import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence, useScroll, useMotionValueEvent } from 'framer-motion';
import { Menu, X, ArrowUpRight } from 'lucide-react';
import { Magnetic } from './interactive';
import { useAuthStore } from '../../stores/authStore';

export function Logo({ className = '' }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg viewBox="0 0 28 28" className="h-7 w-7" aria-hidden>
        <defs>
          <linearGradient id="cx-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#7AAEFF" />
            <stop offset="1" stopColor="#2EE6C5" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="26" height="26" rx="8" fill="#0A0E18" stroke="rgba(255,255,255,0.12)" />
        <path d="M6 17c2.5-3 5-3 7.5 0s5 3 8.5-1" stroke="url(#cx-g)" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <path d="M6 12c2.5-3 5-3 7.5 0s5 3 8.5-1" stroke="url(#cx-g)" strokeWidth="2.2" fill="none" strokeLinecap="round" opacity="0.45" />
      </svg>
      <span className="text-[17px] font-semibold tracking-tight text-white">Civica<span className="text-azure-400">X</span></span>
    </span>
  );
}

const LINKS = [
  { href: '#engine', label: 'Engine' },
  { href: '#how', label: 'How it works' },
  { href: '#platform', label: 'Platform' },
  { href: '#roles', label: 'Roles' },
];

export function LandingNav() {
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  useMotionValueEvent(scrollY, 'change', (v) => setScrolled(v > 40));

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);

  return (
    <header className="fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-3 sm:pt-4">
      <motion.nav
        initial={{ y: -30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        className={`flex w-full max-w-[1100px] items-center justify-between rounded-full border py-2 pl-4 pr-2 transition-[background-color,border-color,box-shadow] duration-500 ${
          scrolled ? 'border-white/10 bg-[#070a13]/75 shadow-[0_10px_40px_-10px_rgba(0,0,0,0.6)] backdrop-blur-xl' : 'border-transparent bg-transparent'
        }`}
        aria-label="Main"
      >
        <Link to="/" aria-label="CivicaX home"><Logo /></Link>

        <div className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="rounded-full px-3.5 py-2 text-[14px] text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white">
              {l.label}
            </a>
          ))}
        </div>

        <div className="hidden items-center gap-2 md:flex">
          {isAuthenticated ? (
            <Magnetic strength={0.2}>
              <Link to="/dashboard" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-5 text-[14px] font-medium text-[#04060c] hover:bg-azure-300">
                Open dashboard <ArrowUpRight className="h-4 w-4" />
              </Link>
            </Magnetic>
          ) : (
            <>
              <Link to="/login" className="rounded-full px-4 py-2 text-[14px] text-slate-300 transition-colors hover:text-white">Sign in</Link>
              <Magnetic strength={0.2}>
                <Link to="/register" className="inline-flex h-10 items-center rounded-full bg-white px-5 text-[14px] font-medium text-[#04060c] transition-colors hover:bg-azure-300">
                  Get started
                </Link>
              </Magnetic>
            </>
          )}
        </div>

        <button type="button" onClick={() => setOpen((o) => !o)} className="grid h-10 w-10 place-items-center rounded-full text-white md:hidden" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open}>
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </motion.nav>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
            className="absolute inset-x-3 top-[70px] rounded-3xl border border-white/10 bg-[#070a13]/95 p-3 backdrop-blur-xl md:hidden"
          >
            {LINKS.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-2xl px-4 py-3 text-[15px] text-slate-200 hover:bg-white/[0.05]">{l.label}</a>
            ))}
            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
              {isAuthenticated ? (
                <Link to="/dashboard" className="col-span-2 rounded-full bg-white py-3 text-center text-[15px] font-medium text-[#04060c]">Open dashboard</Link>
              ) : (
                <>
                  <Link to="/login" className="rounded-full border border-white/15 py-3 text-center text-[15px] text-white">Sign in</Link>
                  <Link to="/register" className="rounded-full bg-white py-3 text-center text-[15px] font-medium text-[#04060c]">Get started</Link>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
