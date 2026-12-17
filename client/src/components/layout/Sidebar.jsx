import { useEffect, useRef, useState } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { LogOut, ChevronsUpDown, UserRound, Activity } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTranslation } from '../../i18n';
import { useRiskStore, riskMeta } from '../../stores/riskStore';
import { navForRole, ROLE_LABEL } from './navConfig';

export function BrandMark({ className = '' }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg viewBox="0 0 28 28" className="h-7 w-7 shrink-0" aria-hidden>
        <defs>
          <linearGradient id="cx-side-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#7AAEFF" />
            <stop offset="1" stopColor="#2EE6C5" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="26" height="26" rx="8" fill="#0A0E18" />
        <path d="M6 17c2.5-3 5-3 7.5 0s5 3 8.5-1" stroke="url(#cx-side-g)" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <path d="M6 12c2.5-3 5-3 7.5 0s5 3 8.5-1" stroke="url(#cx-side-g)" strokeWidth="2.2" fill="none" strokeLinecap="round" opacity="0.45" />
      </svg>
      <span className="text-[17px] font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>Civica<span className="text-azure-500">X</span></span>
    </span>
  );
}

function timeAgo(iso) {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

export function BasinStatus({ compact = false }) {
  const { risk, status } = useRiskStore();
  const meta = riskMeta(risk?.level);
  const limited = risk?.status === 'insufficient_data';
  return (
    <Link to="/emergency" className="group block rounded-2xl border p-3.5 transition-colors hover:bg-[var(--hover-bg)]" style={{ borderColor: 'var(--bg-card-border)', background: 'var(--bg-card-subtle)' }}>
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.12em]" style={{ color: 'var(--text-muted)' }}>
          <Activity className="h-3 w-3" /> Mandakini basin
        </span>
        {risk && <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>{timeAgo(risk.computedAt)}</span>}
      </div>
      {risk ? (
        <div className="mt-2 flex items-center gap-2.5">
          <span className="relative flex h-2.5 w-2.5">
            {!limited && risk.level !== 'green' && <span className="absolute inset-0 animate-ping rounded-full opacity-60" style={{ background: meta.color }} />}
            <span className="relative h-2.5 w-2.5 rounded-full" style={{ background: limited ? '#94A3B8' : meta.color }} />
          </span>
          <span className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>{meta.label}</span>
          <span className="ml-auto font-mono text-[13px]" style={{ color: 'var(--text-secondary)' }}>{Math.round(risk.score ?? 0)}<span style={{ color: 'var(--text-muted)' }}>/100</span></span>
        </div>
      ) : (
        <div className="mt-2 text-[13px]" style={{ color: 'var(--text-muted)' }}>{status === 'error' ? 'Live feed unreachable' : 'Loading live risk…'}</div>
      )}
      {!compact && limited && <div className="mt-1.5 text-[11.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>Limited sensor data — confidence is low.</div>}
    </Link>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const signOut = async () => {
    setOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div ref={ref} className="relative">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6, scale: 0.98 }}
            className="absolute bottom-[calc(100%+8px)] left-0 right-0 z-50 rounded-xl border p-1.5"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--bg-card-border)', boxShadow: 'var(--glass-shadow-heavy)' }}
          >
            <Link to="/profile" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] hover:bg-[var(--hover-bg)]" style={{ color: 'var(--text-primary)' }}>
              <UserRound className="h-4 w-4" /> Profile & settings
            </Link>
            <button type="button" onClick={signOut} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13.5px] text-red-500 hover:bg-red-500/10">
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-[var(--hover-bg)]">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-azure-500 to-signal-500 text-[13px] font-semibold text-white">
          {(user?.name || 'U').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}>{user?.name || 'User'}</span>
          <span className="block truncate text-[12px]" style={{ color: 'var(--text-muted)' }}>
            {ROLE_LABEL[user?.role] || 'Citizen'}{user?.offline ? ' · offline demo' : user?.isGuest ? ' · guest' : ''}
          </span>
        </span>
        <ChevronsUpDown className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
      </button>
    </div>
  );
}

export function Sidebar({ mobile = false, onNavigate }) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const groups = navForRole(user?.role || 'citizen');

  return (
    <aside
      className={`${mobile ? 'flex w-full' : 'hidden w-[var(--sidebar-width)] md:flex'} fixed left-0 top-0 z-40 h-[100dvh] flex-col border-r`}
      style={{ background: 'var(--bg-nav)', borderColor: 'var(--divider)', backdropFilter: 'var(--glass-blur-nav)', WebkitBackdropFilter: 'var(--glass-blur-nav)' }}
      aria-label="Primary"
    >
      <div className="flex h-16 shrink-0 items-center px-5">
        <Link to="/dashboard" onClick={onNavigate}><BrandMark /></Link>
      </div>

      <div className="px-3 pb-2"><BasinStatus /></div>

      <nav className="no-scrollbar flex-1 overflow-y-auto px-3 pb-4">
        {groups.map((g) => (
          <div key={g.id} className="mt-4 first:mt-2">
            <div className="px-3 pb-1.5 text-[11px] font-medium uppercase tracking-[0.12em]" style={{ color: 'var(--text-muted)' }}>{g.label}</div>
            <ul className="space-y-0.5">
              {g.items.map((item) => (
                <li key={item.path}>
                  <NavLink to={item.path} onClick={onNavigate}
                    className={({ isActive }) => `group relative flex items-center gap-3 rounded-xl px-3 py-2 text-[14px] transition-colors ${isActive ? 'font-medium' : 'hover:bg-[var(--hover-bg)]'}`}
                    style={({ isActive }) => ({ color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)' })}
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <motion.span layoutId={mobile ? 'nav-active-m' : 'nav-active'} className="absolute inset-0 rounded-xl"
                            style={{ background: 'var(--hover-bg)', boxShadow: 'inset 0 0 0 1px var(--bg-card-border)' }}
                            transition={{ type: 'spring', stiffness: 420, damping: 34 }} />
                        )}
                        <item.icon className={`relative h-[18px] w-[18px] ${isActive ? 'text-azure-500' : ''}`} style={isActive ? undefined : { color: 'var(--text-muted)' }} />
                        <span className="relative">{t(item.key, null, item.label)}</span>
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t p-3" style={{ borderColor: 'var(--divider)' }}>
        <UserMenu />
      </div>
    </aside>
  );
}
