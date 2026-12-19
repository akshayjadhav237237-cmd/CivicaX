import { CheckCircle2, Waves } from 'lucide-react';
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { GlassCard } from '../ui/GlassCard';
import api from '../../services/api';

export default function ActiveFloodAlerts({ onDispatch }) {
  const [alerts, setAlerts] = useState([]);
  const [meta, setMeta] = useState({ total: 0, orange: 0, red: 0 });
  const [loading, setLoading] = useState(true);
  const [expandedBriefings, setExpandedBriefings] = useState({});

  const toggleBriefing = (alertId) => {
    setExpandedBriefings((prev) => ({
      ...prev,
      [alertId]: !prev[alertId],
    }));
  };

  const fetchAlerts = async () => {
    try {
      const res = await api.get('/emergency/flood-predictions/active');
      setAlerts(res.data ?? []);
      setMeta(res.meta ?? { total: 0, orange: 0, red: 0 });
    } catch {
      toast.error('Failed to load active flood alerts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAlerts();
    const interval = setInterval(fetchAlerts, 120000);
    return () => clearInterval(interval);
  }, []);

  /* ── Loading skeleton ── */
  if (loading) {
    return (
      <div>
        {[0, 1].map((i) => (
          <div
            key={i}
            className="glass-card p-4 mb-3 animate-pulse rounded-2xl"
          >
            <div className="h-5 bg-slate-200 rounded w-1/2 mb-3" />
            <div className="grid grid-cols-2 gap-2 mb-3">
              {[0, 1, 2, 3].map((j) => (
                <div key={j} className="h-4 bg-slate-200 rounded" />
              ))}
            </div>
            <div className="h-4 bg-slate-200 rounded w-3/4 mb-3" />
            <div className="h-9 bg-slate-200 rounded-xl" />
          </div>
        ))}
      </div>
    );
  }

  /* ── All-clear state ── */
  if (meta.total === 0) {
    return (
      <div className="glass-card p-6 flex flex-col items-center justify-center gap-3">
        <CheckCircle2 className="h-10 w-10 text-green-600" aria-hidden="true" />
        <h3 className="font-bold text-green-700 dark:text-green-300">All Clear — No Active Flood Emergencies</h3>
        <p className="text-sm text-slate-600 dark:text-slate-400">All zones within safe flood parameters.</p>
      </div>
    );
  }

  /* ── Active alerts ── */
  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <Waves className="h-5 w-5 text-red-500" aria-hidden="true" /> Active Flood Emergencies
        </h3>
        <div className="flex gap-2">
          {meta.orange > 0 && (
            <span className="text-xs bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800/40 px-2.5 py-1 rounded-full font-bold">
              {meta.orange} ORANGE
            </span>
          )}
          {meta.red > 0 && (
            <span className="text-xs bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/40 px-2.5 py-1 rounded-full font-bold animate-pulse">
              {meta.red} RED
            </span>
          )}
        </div>
      </div>

      {/* Alert cards */}
      {alerts.map((item, idx) => {
        const isRed = item.alertLevel === 'red';
        const badgeBg = isRed
          ? 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/40'
          : 'bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-800/40';
        const overflowPct = Math.round((item.riverStatus?.overflowRatio || 0) * 100);
        const eta = Math.round(item.riverStatus?.etaMinutes || 0);
        const pop = (item.populationAtRisk || 0).toLocaleString();
        const alertSince = item.createdAt
          ? new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : '—';
        const rn = item.resourcesNeeded;

        return (
          <GlassCard key={item._id ?? idx} className="p-4 mb-3">
            {/* Header row */}
            <div className="flex items-center justify-between mb-3">
              <span className="font-bold text-slate-800 dark:text-slate-100 truncate">{item.zoneName ?? `Zone ${item.zoneId}`}</span>
              <span className={`text-xs px-2.5 py-1 rounded-full font-bold uppercase ${badgeBg}`}>
                {item.alertLevel}
              </span>
            </div>

            {/* Stats grid */}
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm mb-3">
              <div className="text-slate-500 dark:text-slate-400 font-medium">
                Overflow:{' '}
                <span className="font-bold text-slate-800 dark:text-slate-200">{overflowPct}% of capacity</span>
              </div>
              <div className="text-slate-500 dark:text-slate-400 font-medium">
                Pop. at risk:{' '}
                <span className="font-bold text-slate-800 dark:text-slate-200">{pop}</span>
              </div>
              <div className="text-slate-500 dark:text-slate-400 font-medium">
                ETA:{' '}
                <span className="font-bold text-slate-800 dark:text-slate-200">{eta} min</span>
              </div>
              <div className="text-slate-500 dark:text-slate-400 font-medium">
                Alert since:{' '}
                <span className="font-bold text-slate-800 dark:text-slate-200">{alertSince}</span>
              </div>
            </div>

            {/* Resources row */}
            {rn && (
              <p className="text-xs text-slate-700 dark:text-slate-300 font-medium mb-1">
                {rn.rescueBoats} boats &nbsp;·&nbsp; {rn.ambulances} ambulances &nbsp;·&nbsp; {(rn.reliefKits ?? 0).toLocaleString()} kits
              </p>
            )}

            {/* Dispatch button */}
            <button
              onClick={() => onDispatch({ event: item, resources: item.resourcesNeeded })}
              className="mt-3 w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm transition-colors shadow-sm cursor-pointer"
            >
              Dispatch Resources
            </button>

            {/* Collapsible Briefing Section */}
            {item.governmentBriefing && (
              <div className="mt-3 pt-3 border-t border-slate-200/50 dark:border-slate-800 text-left">
                <button
                  type="button"
                  onClick={() => toggleBriefing(item._id ?? idx)}
                  className="text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center gap-1.5 transition-colors focus:outline-none cursor-pointer"
                >
                  <span
                    style={{
                      display: 'inline-block',
                      transform: expandedBriefings[item._id ?? idx] ? 'rotate(90deg)' : 'rotate(0deg)',
                      transition: 'transform 0.15s ease',
                    }}
                  >
                    ▶
                  </span>
                  Situation report
                </button>
                {expandedBriefings[item._id ?? idx] && (
                  <div
                    style={{
                      fontFamily: 'monospace',
                      fontSize: '13px',
                      padding: '12px',
                      borderLeft: `3px solid ${item.alertLevel === 'red' ? '#EF4444' : '#F97316'}`,
                    }}
                    className="backdrop-blur-sm mt-2 rounded-lg bg-slate-50/80 dark:bg-slate-900/60 text-slate-800 dark:text-slate-100 border border-l-0 border-slate-200/50 dark:border-slate-800"
                  >
                    <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2 select-none">
                      Briefing · {item.createdAt ? new Date(item.createdAt).toLocaleString() : 'N/A'}
                    </div>
                    <div className="whitespace-pre-wrap leading-relaxed">{item.governmentBriefing}</div>
                  </div>
                )}
              </div>
            )}
          </GlassCard>
        );
      })}
    </div>
  );
}
