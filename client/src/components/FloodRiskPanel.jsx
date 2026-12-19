/**
 * FloodRiskPanel.jsx — Live Satellite Intelligence Panel
 *
 * Mandakini Basin disaster pipeline:
 *   - Flood risk gauge (0–100 composite score)
 *   - 4 factor contribution bars (rain, forecast, soil, terrain)
 *   - Stat cards (current rain, 24h forecast, soil saturation %)
 *   - Data source badges
 *   - Live WebSocket updates via 'flood:risk-update' event
 *
 * Props:
 *   socket — Socket.io client instance (from useSocket hook or parent)
 */

import { useEffect, useState, useCallback } from 'react';
import { useTranslation } from '../i18n';
import { RefreshCw, CloudRain, Droplets, Mountain, Clock, Satellite, Waves } from 'lucide-react';
import { FloodRiskGauge } from './FloodRiskGauge';
import { useRiskStore } from '../stores/riskStore';

const POLL_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

const levelColors = {
  green:  { text: 'var(--alert-safe-text)',     bg: 'var(--alert-safe-bg)',     border: 'var(--alert-safe-border)' },
  yellow: { text: 'var(--alert-watch-text)',    bg: 'var(--alert-watch-bg)',    border: 'var(--alert-watch-border)' },
  orange: { text: 'var(--alert-warning-text)',  bg: 'var(--alert-warning-bg)',  border: 'var(--alert-warning-border)' },
  red:    { text: 'var(--alert-critical-text)', bg: 'var(--alert-critical-bg)', border: 'var(--alert-critical-border)' },
};

const sourceLabels = {
  open_meteo:        'Open-Meteo',
  GPM_IMERG:         'NASA GPM',
  default_fallback:  'SMAP Fallback',
  SMAP:              'NASA SMAP',
  open_elevation:    'SRTM/OE',
  opentopo:          'OpenTopo',
  hardcoded_fallback:'Valley DEM',
  unavailable:       'No data',
  missing:           'No data',
  open_meteo_model:  'Open-Meteo model',
};


function FactorBar({ label, contribution, weight, value, unit, source }) {
  const pct = Math.min(100, Math.max(0, contribution));
  const barColor = pct > 70 ? '#ef4444' : pct > 40 ? '#f97316' : pct > 20 ? '#eab308' : '#22c55e';

  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
        <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)', fontFamily: 'var(--font-heading)' }}>
          {label}
        </span>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{value !== null && value !== undefined ? `${value} ${unit}` : '--'}</span>
          <span style={{
            fontSize: 9, padding: '1px 5px', borderRadius: 4,
            background: 'var(--hover-bg)', color: 'var(--text-muted)', fontWeight: 600,
            border: '1px solid var(--divider)'
          }}>
            {sourceLabels[source] || source || 'live'}
          </span>
        </div>
      </div>
      <div style={{ height: 6, borderRadius: 999, background: 'var(--divider)', overflow: 'hidden' }}>
        <div style={{
          height: '100%', borderRadius: 999,
          width: `${pct}%`,
          background: barColor,
          transition: 'width 1s ease, background 0.5s ease',
        }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 2 }}>
        <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>w={weight}</span>
        <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>{pct.toFixed(1)}pts</span>
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, unit, color = '#3b82f6', sub }) {
  return (
    <div style={{
      background: 'var(--bg-card)',
      border: '1px solid var(--bg-card-border)',
      borderRadius: 12,
      padding: '10px 12px',
      display: 'flex',
      flexDirection: 'column',
      gap: 2,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <div style={{
          width: 28, height: 28, borderRadius: 8,
          background: `${color}18`, display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Icon size={14} color={color} />
        </div>
        <span style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
          {label}
        </span>
      </div>
      <div style={{ paddingLeft: 34 }}>
        <span style={{ fontSize: 18, fontWeight: 800, color: color, fontFamily: 'var(--font-heading)' }}>
          {value ?? '--'}
        </span>
        {unit && <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 3 }}>{unit}</span>}
        {sub && <p style={{ fontSize: 10, color: 'var(--text-muted)', margin: 0, marginTop: 1 }}>{sub}</p>}
      </div>
    </div>
  );
}

// eslint-disable-next-line no-unused-vars
export function FloodRiskPanel({ socket }) {
  const { t } = useTranslation();
  // Shared live picture (REST + `flood:risk-update` socket) — no invented fallback numbers
  const { risk, status, fetchRisk } = useRiskStore();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchRiskData = useCallback(async () => {
    setIsRefreshing(true);
    await fetchRisk({ force: true });
    setIsRefreshing(false);
  }, [fetchRisk]);

  useEffect(() => { fetchRisk(); }, [fetchRisk]);

  const isLoading = !risk && status !== 'error';
  if (!risk && status === 'error') {
    return (
      <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
        <p style={{ margin: '0 0 8px' }}>Live basin data is unreachable right now.</p>
        <button type="button" onClick={fetchRiskData} style={{ color: 'var(--color-primary)', fontWeight: 600 }}>Retry</button>
      </div>
    );
  }

  const effectiveData = risk || {};
  const lastUpdated = effectiveData.computedAt ? new Date(effectiveData.computedAt) : new Date();
  const score   = effectiveData.score ?? 0;
  const level   = effectiveData.level ?? 'green';
  const factors = effectiveData.factors || {};
  const colors  = levelColors[level] || levelColors.green;

  const q = effectiveData.quality || {};
  const rainfallMmHr    = q.rain === 'missing' ? null : factors.rain?.value ?? null;
  const forecast24h     = q.forecast === 'missing' ? null : factors.forecast?.value ?? null;
  const soilPct         = q.soil === 'missing' ? null : factors.soil?.saturationPct ?? null;
  const soilSource      = factors.soil?.source ?? 'missing';
  const overflowDetected = !!effectiveData.overflowDetected;

  if (isLoading) {
    return (
      <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
        <RefreshCw size={18} style={{ animation: 'spin 1s linear infinite', marginBottom: 8 }} />
        <p style={{ margin: 0 }}>Loading satellite pipeline data...</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Satellite size={14} color="#4C8DFF" />
          <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            Mandakini basin now
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {lastUpdated && (
            <span style={{ fontSize: 10, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 3 }}>
              <Clock size={9} />
              {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          <button
            onClick={() => fetchRiskData()}
            disabled={isRefreshing}
            style={{
              background: 'none', border: 'none', cursor: 'pointer', padding: 4,
              borderRadius: 6, display: 'flex', alignItems: 'center',
            }}
            title="Refresh satellite data"
          >
            <RefreshCw size={13} color="#94a3b8" style={{ animation: isRefreshing ? 'spin 1s linear infinite' : 'none' }} />
          </button>
        </div>
      </div>

      {/* Overflow alert banner */}
      {overflowDetected && (
        <div style={{
          background: '#fef2f2', border: '1px solid #fca5a5',
          borderRadius: 10, padding: '8px 12px',
          display: 'flex', alignItems: 'center', gap: 8,
          animation: 'pulse 2s infinite',
        }}>
          <Waves size={16} color="#dc2626" aria-hidden="true" />
          <span style={{ fontSize: 11, fontWeight: 700, color: '#dc2626' }}>
            OVERFLOW DETECTED — Street-level flood data available on map
          </span>
        </div>
      )}

      {/* Gauge + Recommendation */}
      <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
        <FloodRiskGauge score={score} level={level} size={120} />
        <div style={{ flex: 1 }}>
          <div style={{
            background: colors.bg, border: `1px solid ${colors.border}`,
            borderRadius: 10, padding: '10px 12px', fontSize: 11, lineHeight: 1.5,
            color: colors.text, fontWeight: 500,
            transition: 'background 0.8s ease, border-color 0.8s ease',
          }}>
            {effectiveData.recommendation
              ? effectiveData.recommendation.replace(/^[^\s]+ /, '')  // strip leading emoji from text
              : 'Mandakini river overflow risk active — prompt precautionary measures advised.'}
          </div>
        </div>
      </div>

      {/* Stat cards — 3-wide grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
        <StatCard
          icon={CloudRain}
          label="Rain"
          value={rainfallMmHr?.toFixed(1)}
          unit="mm/hr"
          color="#3b82f6"
          sub={rainfallMmHr == null ? 'No data' : sourceLabels[factors.rain?.source] || 'NASA GPM'}
        />
        <StatCard
          icon={CloudRain}
          label="24h Fore."
          value={forecast24h?.toFixed(0)}
          unit="mm"
          color="#0EA5E9"
          sub={forecast24h == null ? 'No data' : 'Open-Meteo'}
        />
        <StatCard
          icon={Droplets}
          label="Soil"
          value={soilPct}
          unit="%"
          color={soilPct > 85 ? '#ef4444' : soilPct > 65 ? '#f97316' : '#22c55e'}
          sub={soilPct == null ? 'No data' : sourceLabels[soilSource] || soilSource}
        />
      </div>

      {/* Factor contribution bars */}
      {Object.keys(factors).length > 0 && (
        <div style={{
          background: 'var(--bg-card)', borderRadius: 10,
          border: '1px solid var(--bg-card-border)', padding: '12px 14px',
        }}>
          <p style={{
            margin: '0 0 10px', fontSize: 10, fontWeight: 700,
            color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em',
          }}>
            Score Factors
          </p>
          {factors.rain && (
            <FactorBar
              label="Current Rainfall"
              contribution={factors.rain.contribution}
              weight={factors.rain.weight}
              value={factors.rain.value?.toFixed(1)}
              unit="mm/hr"
              source={factors.rain.source}
            />
          )}
          {factors.forecast && (
            <FactorBar
              label="24h Forecast"
              contribution={factors.forecast.contribution}
              weight={factors.forecast.weight}
              value={factors.forecast.value?.toFixed(0)}
              unit="mm"
              source={factors.forecast.source}
            />
          )}
          {factors.soil && (
            <FactorBar
              label={t("metrics.soil_saturation", null, "Soil Saturation")}
              contribution={factors.soil.contribution}
              weight={factors.soil.weight}
              value={factors.soil.value?.toFixed(3)}
              unit="m³/m³"
              source={factors.soil.source}
            />
          )}
          {factors.terrain && (
            <FactorBar
              label="Valley Slope"
              contribution={factors.terrain.contribution}
              weight={factors.terrain.weight}
              value={factors.terrain.value?.toFixed(4)}
              unit="m/m"
              source={factors.terrain.source}
            />
          )}
        </div>
      )}
    </div>
  );
}
