import { useCallback, useEffect, useState } from 'react';
import { Sparkles, RefreshCw, Copy } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useSocketEvent } from '../../hooks/useWebSocket';
import { GlassCard } from '../ui/GlassCard';
import { GlassButton } from '../ui/GlassButton';
import { GlassBadge } from '../ui/GlassBadge';
import { timeAgo, apiError } from '../../utils/format';
import { useLanguageStore } from '../../stores/languageStore';

const SOURCE = { gemini: 'Written by Gemini', openai: 'Written by OpenAI', rules: 'Rule-based summary (no AI key set)' };
const LEVEL = { green: 'safe', yellow: 'watch', orange: 'warning', red: 'critical' };

/** AI situation briefing for the District Collector, regenerated per zone on demand. */
export function SituationBriefingPanel() {
  const [data, setData] = useState(null);
  const [zoneId, setZoneId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const language = useLanguageStore((s) => s.language);

  const load = useCallback(async (z) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/government/briefing', { params: { zoneId: z || undefined, lang: language } });
      setData(res.data.data);
    } catch (err) {
      setError(apiError(err, 'The briefing is not available right now.'));
    } finally {
      setLoading(false);
    }
  }, [language]);

  useEffect(() => { load(zoneId); }, [load, zoneId]);

  // A zone changing level is exactly when a fresh briefing is needed.
  useSocketEvent('zone:flood-prediction', (p) => {
    if (!zoneId || p.zoneId === zoneId) load(zoneId);
  });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${data.zoneName} — ${String(data.alertLevel).toUpperCase()}\n\n${data.briefing}`);
      toast.success('Briefing copied');
    } catch {
      toast.error('Could not copy');
    }
  };

  return (
    <GlassCard padding="p-5" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-heading)' }}>
          <Sparkles size={20} /> Situation briefing
        </h2>
        <div className="flex items-center gap-2">
          {data?.zones?.length > 0 && (
            <select
              aria-label="Zone"
              value={zoneId}
              onChange={(e) => setZoneId(e.target.value)}
              className="rounded-lg border px-2 py-1.5 text-xs font-medium"
              style={{ background: 'var(--bg-card)', color: 'var(--text-primary)', borderColor: 'var(--bg-card-border)' }}
            >
              <option value="">Most threatened zone</option>
              {data.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
            </select>
          )}
          <GlassButton size="sm" variant="ghost" onClick={() => load(zoneId)} disabled={loading} ariaLabel="Regenerate briefing">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </GlassButton>
        </div>
      </div>

      {error ? (
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>{error}</p>
      ) : !data ? (
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>Generating briefing…</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-bold" style={{ color: 'var(--text-primary)' }}>{data.zoneName}</span>
            <GlassBadge level={LEVEL[data.alertLevel] || 'info'} />
            {data.populationAtRisk > 0 && <span style={{ color: 'var(--text-secondary)' }}>{Number(data.populationAtRisk).toLocaleString('en-IN')} people at risk</span>}
          </div>
          <div className="whitespace-pre-wrap rounded-xl p-4 text-sm leading-relaxed" style={{ background: 'var(--bg-subtle)', color: 'var(--text-primary)' }}>
            {data.briefing}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
            <span>{SOURCE[data.source] || data.source} · {timeAgo(data.generatedAt)}</span>
            <button type="button" onClick={copy} className="flex items-center gap-1 font-semibold underline"><Copy size={12} /> Copy</button>
          </div>
        </>
      )}
    </GlassCard>
  );
}
