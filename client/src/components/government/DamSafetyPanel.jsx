import { useEffect, useState } from 'react';
import { Waves } from 'lucide-react';
import api from '../../services/api';
import { GlassCard } from '../ui/GlassCard';
import { GlassBadge } from '../ui/GlassBadge';

const LEVEL = { safe: 'safe', watch: 'watch', warning: 'warning', critical: 'critical', danger: 'critical' };

/** Dam, weir and glacial-lake safety: storage, structural integrity and inflow vs outflow. */
export function DamSafetyPanel() {
  const [dams, setDams] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const load = () => api.get('/emergency/dam-risk')
      .then((r) => { if (alive) { setDams(r.data.data || []); setError(''); } })
      .catch(() => alive && setError('Dam telemetry is unavailable right now.'));
    load();
    const t = setInterval(load, 120000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  return (
    <GlassCard padding="p-5" className="flex flex-col gap-4">
      <h2 className="flex items-center gap-2 text-lg font-bold" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-heading)' }}>
        <Waves size={20} /> Dam & structural safety
      </h2>
      {error && <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>{error}</p>}
      <ul className="flex flex-col gap-3">
        {dams.map((d) => {
          const net = d.inflowRate - d.outflowRate;
          return (
            <li key={d.id} className="rounded-xl p-3" style={{ background: 'var(--bg-subtle)' }}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{d.name}</div>
                  <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>{d.location}</div>
                </div>
                <GlassBadge level={LEVEL[d.status] || 'info'} label={d.status} />
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                <div>
                  <div className="font-bold" style={{ color: 'var(--text-primary)' }}>{Math.round(d.waterLevelPct)}%</div>
                  <span>Storage</span>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--bg-card)' }}>
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, d.waterLevelPct)}%`, background: d.waterLevelPct > 85 ? '#dc2626' : d.waterLevelPct > 65 ? '#ea580c' : '#2563eb' }} />
                  </div>
                </div>
                <div>
                  <div className="font-bold" style={{ color: 'var(--text-primary)' }}>{Math.round(d.structuralIntegrity * 100)}%</div>
                  structural integrity
                </div>
                <div>
                  <div className="font-bold" style={{ color: net > 0 ? '#ea580c' : 'var(--text-primary)' }}>{net > 0 ? '+' : ''}{net.toFixed(1)} m³/s</div>
                  net inflow
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </GlassCard>
  );
}
