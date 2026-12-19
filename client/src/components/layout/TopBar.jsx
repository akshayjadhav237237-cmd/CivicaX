import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bell, Search, Sun, Moon, Zap, CornerDownLeft, MapPin, AlertCircle, FileText, ShieldAlert, Loader2, CheckCheck,
} from 'lucide-react';
import { useNotificationStore } from '../../stores/notificationStore';
import { useAuth } from '../../hooks/useAuth';
import { useThemeStore } from '../../stores/themeStore';
import { useSimulationStore } from '../../stores/simulationStore';
import { useRiskStore, riskMeta } from '../../stores/riskStore';
import { LanguageToggle } from '../ui/LanguageToggle';
import { useTranslation } from '../../i18n';
import { GlassDrawer } from '../ui/GlassDrawer';
import api from '../../services/api';
import { flatNav, PAGE_TITLES } from './navConfig';

const TYPE_ICON = { zone: MapPin, alert: AlertCircle, civic: FileText, safety: ShieldAlert };

function timeAgo(iso) {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
}

/** ⌘K command palette: pages, live flood zones and server-side search across alerts and reports. */
function CommandPalette({ open, onClose }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useTranslation();
  const risk = useRiskStore((s) => s.risk);
  const [q, setQ] = useState('');
  const [remote, setRemote] = useState([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) { setQ(''); setRemote([]); setActive(0); setTimeout(() => inputRef.current?.focus(), 30); }
  }, [open]);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) { setRemote([]); return undefined; }
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.get('/emergency/search', { params: { q: query } });
        setRemote(Array.isArray(res.data?.data) ? res.data.data : []);
      } catch {
        setRemote([]);
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [q]);

  const results = useMemo(() => {
    const query = q.trim().toLowerCase();
    const pages = flatNav(user?.role || 'citizen')
      .map((i) => ({ id: `page:${i.path}`, group: 'Pages', title: t(i.key, null, i.label), url: i.path, icon: i.icon }))
      .filter((p) => !query || p.title.toLowerCase().includes(query));
    const zones = (risk?.zones || [])
      .map((z) => ({
        id: `zone:${z.id}`, group: 'Flood zones', title: `Zone ${z.code} · ${z.name}`,
        subtitle: `${riskMeta(z.level).label} · river at ${Math.round((z.loadRatio || 0) * 100)}% of capacity`,
        url: `/emergency?zone=${encodeURIComponent(z.id)}`, icon: MapPin, color: riskMeta(z.level).color,
      }))
      .filter((z) => !query || z.title.toLowerCase().includes(query));
    const seen = new Set(zones.map((z) => z.url));
    const server = remote
      .filter((r) => r.url && !seen.has(r.url))
      .map((r, i) => ({ id: `r:${r.id || i}`, group: 'Records', title: r.title, subtitle: r.subtitle, url: r.url, icon: TYPE_ICON[r.type] || FileText }));
    return [...pages.slice(0, query ? 8 : 6), ...zones.slice(0, 5), ...server.slice(0, 8)];
  }, [q, remote, risk, user, t]);

  useEffect(() => { setActive(0); }, [q]);

  const go = useCallback((r) => { onClose(); if (r?.url) navigate(r.url); }, [navigate, onClose]);

  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); go(results[active]); }
    else if (e.key === 'Escape') onClose();
  };

  let lastGroup = null;
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[80] flex items-start justify-center px-4 pt-[12vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            role="dialog" aria-modal="true" aria-label="Search"
            initial={{ y: -12, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: -12, scale: 0.98 }} transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className="relative w-full max-w-[600px] overflow-hidden rounded-2xl border"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--bg-card-border)', boxShadow: 'var(--glass-shadow-heavy)' }}
          >
            <div className="flex items-center gap-3 border-b px-4" style={{ borderColor: 'var(--divider)' }}>
              <Search className="h-[18px] w-[18px] shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
                placeholder="Search pages, flood zones, alerts, reports…"
                className="h-14 flex-1 border-0 bg-transparent text-[15px] shadow-none outline-none focus:shadow-none"
                style={{ color: 'var(--text-primary)' }}
                role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-activedescendant={results[active]?.id}
              />
              {loading && <Loader2 className="h-4 w-4 animate-spin" style={{ color: 'var(--text-muted)' }} />}
              <kbd className="rounded-md border px-1.5 py-0.5 font-mono text-[10.5px]" style={{ borderColor: 'var(--bg-card-border)', color: 'var(--text-muted)' }}>esc</kbd>
            </div>
            <ul id="cmdk-list" role="listbox" className="max-h-[52vh] overflow-y-auto p-2">
              {results.length === 0 && (
                <li className="px-3 py-10 text-center text-[14px]" style={{ color: 'var(--text-muted)' }}>{loading ? 'Searching…' : `No results for “${q}”`}</li>
              )}
              {results.map((r, i) => {
                const header = r.group !== lastGroup;
                lastGroup = r.group;
                const Icon = r.icon;
                return (
                  <li key={r.id} id={r.id} role="option" aria-selected={i === active}>
                    {header && <div className="px-3 pb-1 pt-3 text-[11px] font-medium uppercase tracking-[0.12em]" style={{ color: 'var(--text-muted)' }}>{r.group}</div>}
                    <button type="button" onMouseMove={() => setActive(i)} onClick={() => go(r)}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left"
                      style={{ background: i === active ? 'var(--hover-bg)' : 'transparent' }}>
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border" style={{ borderColor: 'var(--bg-card-border)' }}>
                        <Icon className="h-4 w-4" style={{ color: r.color || 'var(--text-secondary)' }} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px]" style={{ color: 'var(--text-primary)' }}>{r.title}</span>
                        {r.subtitle && <span className="block truncate text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{r.subtitle}</span>}
                      </span>
                      {i === active && <CornerDownLeft className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function IconButton({ children, label, className = '', ...props }) {
  return (
    <button type="button" aria-label={label} title={label}
      className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors hover:bg-[var(--hover-bg)] ${className}`}
      style={{ color: 'var(--text-secondary)' }} {...props}>
      {children}
    </button>
  );
}

// On phones the bottom tab bar's "More" opens the menu, so the top bar has no menu button there.
export function TopBar() {
  const location = useLocation();
  const { t } = useTranslation();
  const { isDark, toggleTheme } = useThemeStore();
  const openSimulator = useSimulationStore((s) => s.openSimulator);
  const isSimulationRunning = useSimulationStore((s) => s.isRunning);
  const { notifications, unreadCount, markAsRead, markAllAsRead, fetchNotifications } = useNotificationStore();
  const risk = useRiskStore((s) => s.risk);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);

  useEffect(() => {
    fetchNotifications();
    const i = setInterval(fetchNotifications, 60000);
    return () => clearInterval(i);
  }, [fetchNotifications]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); }
      else if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement?.tagName || '') && !document.activeElement?.isContentEditable) { e.preventDefault(); setPalette(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const page = PAGE_TITLES[location.pathname];
  const title = page ? t(page.key, null, page.label) : 'CivicaX';
  useEffect(() => { document.title = page ? `${title} · CivicaX` : 'CivicaX'; }, [page, title]);
  const meta = riskMeta(risk?.level);
  const list = Array.isArray(notifications) ? notifications : [];
  const closePalette = useCallback(() => setPalette(false), []);
  const closeDrawer = useCallback(() => setDrawer(false), []);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b px-4 sm:px-6 lg:px-8"
        style={{ background: 'var(--bg-nav)', borderColor: 'var(--divider)', backdropFilter: 'var(--glass-blur-nav)', WebkitBackdropFilter: 'var(--glass-blur-nav)' }}>
        <h1 className="min-w-0 truncate text-[17px] font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>{title}</h1>

        {risk && (
          <span className="hidden items-center gap-2 rounded-full border px-2.5 py-1 text-[12px] lg:inline-flex" style={{ borderColor: meta.ring, background: meta.soft, color: meta.text }}
            title={`Basin risk ${Math.round(risk.score ?? 0)}/100 · ${risk.status === 'insufficient_data' ? 'limited data' : 'confidence ' + Math.round((risk.confidence ?? 0) * 100) + '%'}`}>
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: meta.color }} />
            Basin {meta.short.toLowerCase()} · {Math.round(risk.score ?? 0)}
          </span>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1.5">
          <button type="button" onClick={() => setPalette(true)}
            className="hidden h-9 w-[260px] items-center gap-2 rounded-full border px-3 text-[13.5px] transition-colors hover:bg-[var(--hover-bg)] md:flex xl:w-[320px]"
            style={{ borderColor: 'var(--bg-card-border)', color: 'var(--text-muted)', background: 'var(--bg-card-subtle)' }}>
            <Search className="h-4 w-4" /> Search…
            <kbd className="ml-auto rounded-md border px-1.5 font-mono text-[10.5px]" style={{ borderColor: 'var(--bg-card-border)' }}>⌘K</kbd>
          </button>
          <IconButton label="Search" className="md:hidden" onClick={() => setPalette(true)}><Search className="h-[18px] w-[18px]" /></IconButton>

          <button type="button" onClick={openSimulator}
            aria-label="Crisis drill"
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-2.5 sm:px-3 text-[12.5px] font-medium transition-colors ${isSimulationRunning ? 'animate-pulse border-red-500 bg-red-600 text-white' : 'border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10'}`}
            title="Run a scripted 60-second crisis drill based on the 2013 Kedarnath flood">
            <Zap className="h-3.5 w-3.5" /><span className="hidden sm:inline">{isSimulationRunning ? 'Drill running' : 'Crisis drill'}</span>
          </button>

          <LanguageToggle className="text-[var(--text-secondary)] hover:bg-[var(--hover-bg)]" />
          <IconButton label={isDark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={toggleTheme}>
            {isDark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
          </IconButton>
          <IconButton label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'} onClick={() => { fetchNotifications(); setDrawer(true); }}>
            <Bell className="h-[18px] w-[18px]" />
            {unreadCount > 0 && (
              <span aria-hidden className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[9.5px] font-bold text-white">{unreadCount > 99 ? '99+' : unreadCount}</span>
            )}
          </IconButton>
        </div>
      </header>

      <CommandPalette open={palette} onClose={closePalette} />

      <GlassDrawer isOpen={drawer} onClose={closeDrawer} title="Notifications" width="400px">
        <div className="mb-4 flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--divider)' }}>
          <span className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{unreadCount} unread</span>
          {unreadCount > 0 && (
            <button type="button" onClick={markAllAsRead} className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-azure-600 hover:text-azure-500 dark:text-azure-400 dark:hover:text-azure-300">
              <CheckCheck className="h-3.5 w-3.5" /> Mark all read
            </button>
          )}
        </div>
        {list.length === 0 ? (
          <div className="py-16 text-center">
            <Bell className="mx-auto h-8 w-8 opacity-30" style={{ color: 'var(--text-muted)' }} />
            <p className="mt-3 text-[14px]" style={{ color: 'var(--text-muted)' }}>You’re all caught up.</p>
          </div>
        ) : (
          <ul className="space-y-1">
            {list.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => !n.isRead && markAsRead(n.id)} className="flex w-full gap-3 rounded-xl p-3 text-left transition-colors hover:bg-[var(--hover-bg)]">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.isRead ? 'bg-transparent' : 'bg-azure-500'}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium" style={{ color: 'var(--text-primary)' }}>{n.title}</span>
                    {n.body && <span className="mt-0.5 block text-[13px] leading-snug" style={{ color: 'var(--text-secondary)' }}>{n.body}</span>}
                    <span className="mt-1 block text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{timeAgo(n.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </GlassDrawer>
    </>
  );
}
