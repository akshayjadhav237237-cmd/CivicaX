import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ReferenceLine, ResponsiveContainer, CartesianGrid,
} from 'recharts';
import {
  CloudRain, Droplets, Sprout, CalendarClock, Users, HardHat, ShieldAlert, Tent, ArrowUpRight, AlertTriangle,
  Info, Map as MapIcon, Navigation, Plus, Siren, RefreshCw, Gauge, Waves,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useAlertStore } from '../stores/alertStore';
import { useRiskStore, riskMeta } from '../stores/riskStore';
import { flatNav, ROLE_LABEL } from '../components/layout/navConfig';
import { useThemeStore } from '../stores/themeStore';
import api from '../services/api';

/* ─── Small building blocks ─────────────────────────────────────────────── */

function Panel({ children, className = '', ...rest }) {
  return (
    <section className={`rounded-[20px] border ${className}`} style={{ background: 'var(--bg-card)', borderColor: 'var(--bg-card-border)', boxShadow: 'var(--shadow)' }} {...rest}>
      {children}
    </section>
  );
}

function PanelHeader({ title, action, hint }) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 pt-5">
      <div>
        <h2 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</h2>
        {hint && <p className="mt-0.5 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>{hint}</p>}
      </div>
      {action}
    </div>
  );
}

const fmt = (v, d = 0) => (v === null || v === undefined || Number.isNaN(v) ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d }));

function timeAgo(iso) {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

const QUALITY_LABEL = { observed: 'observed', model: 'model', fallback: 'estimate', missing: 'no data' };

function Reading({ icon: Icon, label, value, unit, quality }) {
  const q = quality || 'missing';
  return (
    <div className="min-w-0 rounded-2xl border p-3.5" style={{ borderColor: 'var(--bg-card-border)', background: 'var(--bg-card-subtle)' }}>
      <div className="flex items-center gap-1.5 text-[12px]" style={{ color: 'var(--text-muted)' }}><Icon className="h-3.5 w-3.5" />{label}</div>
      <div className="mt-1.5 font-mono text-[20px] tabular-nums" style={{ color: q === 'missing' ? 'var(--text-muted)' : 'var(--text-primary)' }}>
        {q === 'missing' ? '—' : value}<span className="ml-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>{q === 'missing' ? '' : unit}</span>
      </div>
      <div className="mt-0.5 text-[11px]" style={{ color: q === 'observed' ? 'var(--risk-green)' : 'var(--text-muted)' }}>{QUALITY_LABEL[q] || q}</div>
    </div>
  );
}

/* ─── Basin risk hero ───────────────────────────────────────────────────── */

function RiskHero() {
  const { risk, status, fetchRisk } = useRiskStore();
  const meta = riskMeta(risk?.level);
  const limited = risk?.status === 'insufficient_data';
  const q = risk?.quality || {};
  const inp = risk?.inputs || {};

  if (!risk) {
    return (
      <Panel className="p-6">
        <div className="flex items-center gap-3" style={{ color: 'var(--text-muted)' }}>
          {status === 'error' ? <AlertTriangle className="h-5 w-5" /> : <RefreshCw className="h-5 w-5 animate-spin" />}
          <span className="text-[14px]">{status === 'error' ? 'The live risk feed is unreachable right now.' : 'Loading the latest basin assessment…'}</span>
          {status === 'error' && <button type="button" onClick={() => fetchRisk({ force: true })} className="ml-auto text-[13px] font-medium text-azure-600 dark:text-azure-400">Retry</button>}
        </div>
      </Panel>
    );
  }

  const score = Math.round(risk.score ?? 0);
  return (
    <Panel className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(70% 90% at 0% 0%, ${meta.soft}, transparent 60%)` }} />
      <div className="relative grid gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="flex flex-col">
          <div className="flex flex-wrap items-center gap-2 text-[12px]" style={{ color: 'var(--text-muted)' }}>
            <span className="font-medium uppercase tracking-[0.12em]">Mandakini basin · now</span>
            <span>·</span><span>updated {timeAgo(risk.computedAt)}</span>
          </div>
          <div className="mt-4 flex items-end gap-4">
            <div className="font-mono text-[64px] font-medium leading-none tabular-nums" style={{ color: 'var(--text-primary)' }}>{score}</div>
            <div className="pb-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] font-semibold" style={{ color: meta.text, background: meta.soft, boxShadow: `inset 0 0 0 1px ${meta.ring}` }}>
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: meta.color }} />{meta.label}
              </span>
              <div className="mt-1.5 text-[12px]" style={{ color: 'var(--text-muted)' }}>risk score / 100</div>
            </div>
          </div>
          {/* tier bar */}
          <div className="mt-5">
            <div className="relative h-2 rounded-full" style={{ background: 'linear-gradient(90deg, #22C55E 0 40%, #EAB308 40% 60%, #F97316 60% 80%, #EF4444 80% 100%)', opacity: 0.9 }}>
              <motion.span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2" style={{ background: 'var(--bg-elevated)', borderColor: meta.color }}
                initial={false} animate={{ left: `${Math.min(100, Math.max(0, score))}%` }} transition={{ type: 'spring', stiffness: 120, damping: 18 }} />
            </div>
            <div className="mt-1.5 flex justify-between font-mono text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
              <span>0</span><span>40 watch</span><span>60 high</span><span>80 critical</span><span>100</span>
            </div>
          </div>
          <p className="mt-5 text-[14px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{risk.recommendation}</p>
          <div className="mt-auto flex flex-wrap gap-2 pt-5">
            <Link to="/emergency" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-azure-600 px-4 text-[13px] font-medium text-white hover:bg-azure-500"><MapIcon className="h-4 w-4" />Open flood map</Link>
            <Link to="/evacuation" className="inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-[13px] font-medium hover:bg-[var(--hover-bg)]" style={{ borderColor: 'var(--bg-card-border)', color: 'var(--text-primary)' }}><Navigation className="h-4 w-4" />Safe routes</Link>
          </div>
        </div>

        <div className="min-w-0">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
            <Reading icon={CloudRain} label="Rain now" value={fmt(inp.currentMmHr, 1)} unit="mm/h" quality={q.rain} />
            <Reading icon={CalendarClock} label="Next 24 h" value={fmt(inp.forecast24hMm, 0)} unit="mm" quality={q.forecast} />
            <Reading icon={Sprout} label="Soil saturation" value={fmt(inp.saturationPct, 0)} unit="%" quality={q.soil} />
            <Reading icon={Droplets} label="Last 72 h" value={fmt(inp.past72hMm, 0)} unit="mm" quality={inp.past72hMm == null ? 'missing' : q.rain === 'missing' ? 'model' : q.rain} />
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2.5">
            {[
              [Gauge, 'Confidence', `${Math.round((risk.confidence ?? 0) * 100)}%`],
              [Waves, 'Main cause', risk.driver === 'hydraulic' ? 'River load' : 'Weather'],
              [Users, 'People exposed', fmt(risk.populationAtRisk)],
            ].map(([Icon, l, v]) => (
              <div key={l} className="rounded-2xl border px-3.5 py-3" style={{ borderColor: 'var(--bg-card-border)' }}>
                <div className="flex items-center gap-1.5 text-[11.5px]" style={{ color: 'var(--text-muted)' }}><Icon className="h-3 w-3" />{l}</div>
                <div className="mt-1 text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>{v}</div>
              </div>
            ))}
          </div>
          {(limited || risk.warnings?.length > 0) && (
            <div className="mt-3 rounded-2xl border p-3.5 text-[12.5px] leading-relaxed" style={{ borderColor: 'var(--alert-watch-border)', background: 'var(--alert-watch-bg)', color: 'var(--text-secondary)' }}>
              <div className="mb-1 flex items-center gap-1.5 font-medium" style={{ color: 'var(--text-primary)' }}><Info className="h-3.5 w-3.5" />{limited ? 'Limited data — treat this score with caution' : 'Data notes'}</div>
              <ul className="list-disc space-y-0.5 pl-5">
                {(risk.warnings || []).slice(0, 3).map((w) => <li key={w}>{w}</li>)}
              </ul>
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}

/* ─── River profile A → E ───────────────────────────────────────────────── */

function RiverProfile() {
  const zones = useRiskStore((s) => s.risk?.zones) || [];
  if (!zones.length) return null;
  return (
    <Panel>
      <PanelHeader title="River profile" hint="Kedarnath (3,540 m) to Sonprayag (1,810 m) · peak flow vs. channel capacity" action={<Link to="/emergency" className="text-[12.5px] font-medium text-azure-600 hover:text-azure-500 dark:text-azure-400 dark:hover:text-azure-300">Map →</Link>} />
      <div className="grid grid-cols-2 gap-2.5 p-5 sm:grid-cols-3 lg:grid-cols-5">
        {zones.map((z, i) => {
          const m = riskMeta(z.level);
          const pct = Math.round((z.loadRatio || 0) * 100);
          return (
            <Link key={z.id} to={`/emergency?zone=${encodeURIComponent(z.id)}`} className="group rounded-2xl border p-3.5 transition-colors hover:bg-[var(--hover-bg)]" style={{ borderColor: 'var(--bg-card-border)' }}>
              <div className="flex items-center justify-between">
                <span className="grid h-7 w-7 place-items-center rounded-full text-[12px] font-semibold" style={{ color: m.text, background: m.soft, boxShadow: `inset 0 0 0 1px ${m.ring}` }}>{z.code}</span>
                <span className="text-[11px] font-medium" style={{ color: m.text }}>{m.short}</span>
              </div>
              <div className="mt-2.5 truncate text-[13px] font-medium" style={{ color: 'var(--text-primary)' }} title={z.name}>{z.name}</div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--divider)' }}>
                <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, background: pct >= 100 ? m.text : 'var(--color-primary)' }} />
              </div>
              <div className="mt-2 font-mono text-[15px] tabular-nums" style={{ color: pct >= 100 ? m.text : 'var(--text-primary)' }}>{pct}%<span className="ml-1 font-sans text-[11px]" style={{ color: 'var(--text-muted)' }}>of capacity</span></div>
              <div className="mt-0.5 text-[11.5px]" style={{ color: z.depthAtZoneM > 0 ? m.text : 'var(--text-muted)' }}>
                {z.depthAtZoneM > 0 ? `${z.depthAtZoneM.toFixed(2)} m flood depth` : i === 0 ? `peak in ${z.timeToPeakMin} min` : `wave +${z.waveEtaMin} min`}
              </div>
            </Link>
          );
        })}
      </div>
    </Panel>
  );
}

/* ─── 24 h outlook (single series → no legend; tiers as labelled reference lines) ─── */

function OutlookTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  const m = riskMeta(p.level);
  return (
    <div className="rounded-xl border px-3 py-2 text-[12px]" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--bg-card-border)', boxShadow: 'var(--glass-shadow-heavy)', color: 'var(--text-primary)' }}>
      <div className="font-medium">{p.label}</div>
      <div className="mt-1 flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: m.color }} />Score {Math.round(p.score)} · {m.label}</div>
      <div style={{ color: 'var(--text-muted)' }}>Rain {p.precipMm} mm · river {Math.round(p.loadRatio * 100)}% of capacity</div>
    </div>
  );
}

function Outlook() {
  const outlook = useRiskStore((s) => s.risk?.outlook);
  const isDark = useThemeStore((s) => s.isDark);
  const data = useMemo(() => (Array.isArray(outlook) ? outlook : []).map((o) => ({
    ...o,
    label: o.hourOffset === 0 ? 'Now' : `+${o.hourOffset} h`,
  })), [outlook]);
  const peak = data.reduce((a, b) => (b.score > (a?.score ?? -1) ? b : a), null);
  const axis = isDark ? '#768296' : '#667085';
  const grid = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)';
  const line = isDark ? '#7AAEFF' : '#2F6FEA';

  return (
    <Panel className="flex flex-col">
      <PanelHeader title="Next 24 hours" hint={peak ? `Peak risk ${Math.round(peak.score)} (${riskMeta(peak.level).label.toLowerCase()}) at ${peak.label.toLowerCase()}` : 'Hour-by-hour risk from the rainfall forecast'} />
      {data.length > 1 ? (
        <div className="h-[220px] px-2 pb-3 pt-2" role="img" aria-label={`24 hour risk outlook. Peak score ${peak ? Math.round(peak.score) : ''}.`}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 10, right: 46, bottom: 0, left: -18 }}>
              <defs>
                <linearGradient id="outlookFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={line} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={line} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={grid} />
              <XAxis dataKey="label" tick={{ fill: axis, fontSize: 11 }} tickLine={false} axisLine={false} interval={5} />
              <YAxis domain={[0, 100]} ticks={[0, 40, 60, 80, 100]} tick={{ fill: axis, fontSize: 11 }} tickLine={false} axisLine={false} />
              {[[40, 'Watch'], [60, 'High'], [80, 'Critical']].map(([y, l]) => (
                <ReferenceLine key={y} y={y} stroke={axis} strokeDasharray="3 4" strokeOpacity={0.5} label={{ value: l, position: 'right', fill: axis, fontSize: 10.5 }} />
              ))}
              <Tooltip content={<OutlookTooltip />} cursor={{ stroke: axis, strokeOpacity: 0.4 }} />
              <Area type="monotone" dataKey="score" stroke={line} strokeWidth={2} fill="url(#outlookFill)" activeDot={{ r: 5, stroke: 'var(--bg-elevated)', strokeWidth: 2 }} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-12 text-center">
          <CalendarClock className="h-7 w-7 opacity-40" style={{ color: 'var(--text-muted)' }} />
          <p className="text-[13.5px]" style={{ color: 'var(--text-muted)' }}>The rainfall forecast is unavailable, so no hour-by-hour outlook can be computed right now.</p>
        </div>
      )}
    </Panel>
  );
}

/* ─── Alerts & operations ───────────────────────────────────────────────── */

function ActiveAlerts() {
  const { activeAlerts, fetchActiveAlerts } = useAlertStore();
  useEffect(() => { fetchActiveAlerts(); }, [fetchActiveAlerts]);
  const list = Array.isArray(activeAlerts) ? activeAlerts.slice(0, 4) : [];
  return (
    <Panel className="flex flex-col">
      <PanelHeader title="Active alerts" action={<Link to="/alerts" className="text-[12.5px] font-medium text-azure-600 hover:text-azure-500 dark:text-azure-400 dark:hover:text-azure-300">History →</Link>} />
      <div className="flex-1 p-3">
        {list.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 py-10 text-center">
            <span className="grid h-10 w-10 place-items-center rounded-full" style={{ background: 'var(--alert-safe-bg)' }}><ShieldAlert className="h-5 w-5" style={{ color: 'var(--risk-green)' }} /></span>
            <p className="text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}>No active flood alerts</p>
            <p className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>You’ll be notified the moment a zone’s level changes.</p>
          </div>
        ) : list.map((a) => {
          const m = riskMeta(a.level);
          return (
            <div key={a.id} className="flex gap-3 rounded-xl p-2.5">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: m.color }} />
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-medium" style={{ color: 'var(--text-primary)' }}>{a.title}</div>
                <div className="line-clamp-2 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>{a.description}</div>
                <div className="mt-0.5 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>{m.label} · {timeAgo(a.createdAt)}</div>
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function useOpsStats(role) {
  const [s, setS] = useState({ civic: null, safety: null, shelters: null, demo: false });
  useEffect(() => {
    let alive = true;
    (async () => {
      const [civic, safety, pub] = await Promise.all([
        api.get('/civic/stats').then((r) => r.data?.data).catch(() => null),
        api.get('/safety/reports').then((r) => r.data?.data).catch(() => null),
        api.get('/stats/public').then((r) => r.data).catch(() => null),
      ]);
      if (!alive) return;
      setS({
        civic: civic ? (civic.active ?? 0) + (civic.inProgress ?? 0) : null,
        safety: Array.isArray(safety) ? safety.filter((r) => r.urgency === 'immediate' && r.status !== 'resolved').length : null,
        shelters: pub?.data?.safeZonesAvailable ?? null,
        demo: pub?.source === 'demo',
      });
    })();
    return () => { alive = false; };
  }, [role]);
  return s;
}

function OpsStats() {
  const { user } = useAuth();
  const s = useOpsStats(user?.role);
  const items = [
    { icon: HardHat, label: 'Open civic issues', value: s.civic, to: '/civic' },
    { icon: Siren, label: 'Urgent safety reports', value: s.safety, to: '/safety' },
    { icon: Tent, label: 'Shelter beds free', value: s.shelters, to: '/evacuation' },
  ];
  return (
    <Panel>
      <PanelHeader title="Operations" hint={s.demo ? 'Database offline — showing seeded demo records' : undefined} />
      <div className="grid grid-cols-3 gap-2.5 p-5">
        {items.map((it) => (
          <Link key={it.label} to={it.to} className="rounded-2xl border p-3.5 transition-colors hover:bg-[var(--hover-bg)]" style={{ borderColor: 'var(--bg-card-border)' }}>
            <it.icon className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
            <div className="mt-2.5 font-mono text-[22px] tabular-nums" style={{ color: 'var(--text-primary)' }}>{fmt(it.value)}</div>
            <div className="text-[12px] leading-snug" style={{ color: 'var(--text-muted)' }}>{it.label}</div>
          </Link>
        ))}
      </div>
    </Panel>
  );
}

function Shortcuts() {
  const { user } = useAuth();
  const items = flatNav(user?.role || 'citizen').filter((i) => !['/dashboard', '/profile'].includes(i.path));
  return (
    <Panel>
      <PanelHeader title="Go to" />
      <div className="grid grid-cols-2 gap-1.5 p-3 sm:grid-cols-3">
        {items.map((i) => (
          <Link key={i.path} to={i.path} className="group flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13.5px] transition-colors hover:bg-[var(--hover-bg)]" style={{ color: 'var(--text-secondary)' }}>
            <i.icon className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <span className="truncate">{i.label}</span>
            <ArrowUpRight className="ml-auto h-3.5 w-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-60" />
          </Link>
        ))}
      </div>
    </Panel>
  );
}

/* ─── Page ──────────────────────────────────────────────────────────────── */

export function DashboardPage() {
  const { user } = useAuth();
  const hour = new Date().getHours();
  const greet = hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const first = (user?.name || '').split(' ')[0];

  return (
    <div className="space-y-5 pb-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })} · {ROLE_LABEL[user?.role] || 'Citizen'}</p>
          <h1 className="mt-1 text-[26px] font-semibold tracking-[-0.02em]" style={{ color: 'var(--text-primary)' }}>{greet}{first ? `, ${first}` : ''}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/civic" className="inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium hover:bg-[var(--hover-bg)]" style={{ borderColor: 'var(--bg-card-border)', color: 'var(--text-primary)' }}><Plus className="h-4 w-4" />Report an issue</Link>
          <Link to="/safety" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-red-600 px-3.5 text-[13px] font-medium text-white hover:bg-red-500"><Siren className="h-4 w-4" />SOS / report danger</Link>
        </div>
      </div>

      <RiskHero />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <RiverProfile />
          <Outlook />
        </div>
        <div className="min-w-0 space-y-5">
          <ActiveAlerts />
          <OpsStats />
          <Shortcuts />
        </div>
      </div>
    </div>
  );
}

export default DashboardPage;
