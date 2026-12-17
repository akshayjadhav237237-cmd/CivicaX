import { useDeferredValue, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Droplets, CloudRain, Sprout, CalendarClock, Waves, Timer, Users, Truck } from 'lucide-react';
import { runScenario, maxLoad } from './scenario';
import { LEVEL_STYLE, Reveal, RevealText, SpotlightCard } from './interactive';

const PRESETS = [
  { id: 'dry', label: 'Dry day', rain: 0, soil: 0.18, past72: 5, ahead: 1.2 },
  { id: 'monsoon', label: 'Monsoon shower', rain: 6, soil: 0.3, past72: 40, ahead: 1.2 },
  { id: 'heavy', label: 'Heavy spell', rain: 13, soil: 0.36, past72: 80, ahead: 1.2 },
  { id: 'cloudburst', label: 'Cloudburst', rain: 60, soil: 0.38, past72: 60, ahead: 1.2 },
  { id: '2013', label: 'June 2013', rain: 45, soil: 0.43, past72: 300, ahead: 2 },
];

function Slider({ icon: Icon, label, value, min, max, step, unit, onChange, format = (v) => v }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className="block">
      <div className="mb-2 flex items-center justify-between text-[13px]">
        <span className="flex items-center gap-2 text-lp-muted"><Icon className="h-3.5 w-3.5" />{label}</span>
        <span className="font-mono tabular-nums text-lp-fg">{format(value)}<span className="ml-1 text-lp-faint">{unit}</span></span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="cx-range w-full"
        style={{ '--pct': `${pct}%` }}
      />
    </label>
  );
}

function Gauge({ score, level }) {
  const s = LEVEL_STYLE[level] || LEVEL_STYLE.green;
  const R = 74;
  const C = Math.PI * R; // half circle
  return (
    <div className="relative mx-auto w-[200px]">
      <svg viewBox="0 0 180 100" className="w-full">
        <path d="M16 92 A 74 74 0 0 1 164 92" fill="none" stroke="var(--lp-ink)" strokeOpacity="0.08" strokeWidth="10" strokeLinecap="round" />
        {/* tier ticks at 40/60/80 */}
        {[40, 60, 80].map((t) => {
          const a = Math.PI * (1 - t / 100);
          return <line key={t} x1={90 + Math.cos(a) * 64} y1={92 - Math.sin(a) * 64} x2={90 + Math.cos(a) * 84} y2={92 - Math.sin(a) * 84} stroke="var(--lp-ink)" strokeOpacity="0.25" strokeWidth="1" />;
        })}
        <motion.path
          d="M16 92 A 74 74 0 0 1 164 92" fill="none" strokeWidth="10" strokeLinecap="round"
          strokeDasharray={C}
          animate={{ strokeDashoffset: C * (1 - Math.min(100, score) / 100), stroke: s.color }}
          transition={{ type: 'spring', stiffness: 90, damping: 18 }}
          style={{ filter: `drop-shadow(0 0 10px ${s.ring})` }}
        />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <div className="font-mono text-[44px] font-medium leading-none tabular-nums text-lp-fg">{Math.round(score)}</div>
        <div className="mt-1 text-[11px] font-semibold uppercase tracking-[0.18em]" style={{ color: s.color }}>{s.label}</div>
      </div>
    </div>
  );
}

function ZoneProfile({ zones }) {
  return (
    <div className="relative">
      <div className="mb-3 flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.14em] text-lp-faint">
        <span>Kedarnath · 3,540 m</span><span>Sonprayag · 1,810 m</span>
      </div>
      <div className="relative grid grid-cols-5 gap-2">
        <div aria-hidden className="absolute left-0 right-0 top-[18px] h-px bg-gradient-to-r from-azure-400/40 via-azure-400/20 to-azure-400/40" />
        {zones.map((z, i) => {
          const s = LEVEL_STYLE[z.level] || LEVEL_STYLE.green;
          return (
            <motion.div key={z.id} layout className="relative min-w-0" initial={false}>
              <motion.div
                className="relative z-[1] mx-auto grid h-9 w-9 place-items-center rounded-full border text-[13px] font-semibold"
                animate={{ borderColor: s.ring, backgroundColor: s.bg, color: s.color, boxShadow: z.level === 'red' ? `0 0 24px ${s.ring}` : '0 0 0 rgba(0,0,0,0)' }}
                transition={{ duration: 0.4 }}
              >
                {z.code}
              </motion.div>
              <div className="mt-2.5 rounded-xl border border-lp-ink/[0.06] bg-lp-ink/[0.02] p-2.5 text-center">
                <div className="truncate text-[11.5px] text-lp-text" title={z.name}>{z.name.replace(/^Mandakini /, '')}</div>
                <div className="mt-1.5 font-mono text-[15px] tabular-nums" style={{ color: z.loadRatio >= 1 ? s.color : 'var(--lp-text)' }}>{Math.round(z.loadRatio * 100)}%</div>
                <div className="text-[10px] uppercase tracking-wider text-lp-faint">of capacity</div>
                <div className="mt-1.5 text-[11px] text-lp-muted">
                  {z.depthAtZoneM > 0 ? <span style={{ color: s.color }}>{z.depthAtZoneM.toFixed(2)} m deep</span> : 'dry'}
                </div>
                <div className="text-[10.5px] text-lp-faint">{i === 0 ? 'peak in ' + z.timeToPeakMin + ' min' : `+${z.waveEtaMin} min`}</div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

export function EngineSimulator() {
  const [p, setP] = useState(PRESETS[1]);
  const [active, setActive] = useState('monsoon');
  const deferred = useDeferredValue(p);
  const result = useMemo(() => runScenario({ rainMmHr: deferred.rain, soilMoisture: deferred.soil, past72hMm: deferred.past72, forecastFactor: deferred.ahead }), [deferred]);
  const set = (k) => (v) => { setP((o) => ({ ...o, [k]: v })); setActive(null); };
  const load = maxLoad(result);
  const contrib = result.composite?.contributions || {};
  const res = result.resourcesNeeded || {};

  return (
    <section id="engine" className="relative mx-auto max-w-[1240px] px-5 py-28 sm:px-8 md:py-36">
      <div className="max-w-[720px]">
        <Reveal><div className="eyebrow text-azure-400">The engine · runs in your browser</div></Reveal>
        <h2 className="mt-4 text-[clamp(2rem,4.5vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.03em] text-lp-fg">
          <RevealText text="Same physics that warns the valley." className="block" />
          <RevealText text="Now in your hands." className="block text-lp-faint" delay={0.15} serifWords={['hands']} />
        </h2>
        <Reveal delay={0.1}>
          <p className="mt-5 text-[16.5px] leading-relaxed text-lp-muted">
            Change the weather and watch the SCS curve-number runoff, unit-hydrograph peak and Manning channel capacity
            recompute for every micro-zone from Kedarnath to Sonprayag. It is the exact engine the server runs on live satellite data — not an animation.
          </p>
        </Reveal>
      </div>

      <Reveal delay={0.1} className="mt-12">
        <SpotlightCard className="p-5 sm:p-7" color="rgba(76,141,255,0.10)">
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((pr) => (
              <button
                key={pr.id} type="button"
                onClick={() => { setP(pr); setActive(pr.id); }}
                className={`rounded-full border px-3.5 py-1.5 text-[13px] transition-colors ${active === pr.id ? 'border-lp-fg bg-lp-fg text-lp-bg' : 'border-lp-ink/10 text-lp-text hover:border-lp-ink/25 hover:text-lp-fg'}`}
              >
                {pr.label}
              </button>
            ))}
          </div>

          <div className="mt-7 grid gap-8 lg:grid-cols-[320px_1fr]">
            <div className="space-y-6">
              <Slider icon={CloudRain} label="Rainfall now" value={p.rain} min={0} max={80} step={0.5} unit="mm/h" onChange={set('rain')} />
              <Slider icon={CalendarClock} label="Forecast, next 6 h" value={p.ahead} min={0} max={3} step={0.1} unit="× current" onChange={set('ahead')} format={(v) => v.toFixed(1)} />
              <Slider icon={Sprout} label="Soil moisture" value={p.soil} min={0.05} max={0.45} step={0.01} unit="m³/m³" onChange={set('soil')} format={(v) => v.toFixed(2)} />
              <Slider icon={Droplets} label="Rain in last 3 days" value={p.past72} min={0} max={300} step={5} unit="mm" onChange={set('past72')} />

              <div className="rounded-2xl border border-lp-ink/[0.06] bg-lp-ink/[0.03] p-4">
                <div className="mb-2 text-[11px] uppercase tracking-[0.14em] text-lp-faint">Runoff chain</div>
                <dl className="grid grid-cols-3 gap-2 text-center">
                  <div><dt className="text-[10.5px] text-lp-faint">Curve no.</dt><dd className="font-mono text-[17px] text-lp-fg">{result.runoff.curveNumber.toFixed(0)}</dd></div>
                  <div><dt className="text-[10.5px] text-lp-faint">Storm</dt><dd className="font-mono text-[17px] text-lp-fg">{Math.round(result.runoff.stormDepthMm)}<span className="text-[10px] text-lp-faint"> mm</span></dd></div>
                  <div><dt className="text-[10.5px] text-lp-faint">Runoff</dt><dd className="font-mono text-[17px] text-lp-fg">{result.runoff.runoffMm.toFixed(1)}<span className="text-[10px] text-lp-faint"> mm</span></dd></div>
                </dl>
              </div>
            </div>

            <div className="min-w-0 space-y-6">
              <div className="grid items-center gap-6 sm:grid-cols-[220px_1fr]">
                <Gauge score={result.score} level={result.level} />
                <div className="space-y-3">
                  <p className="text-[14.5px] leading-relaxed text-lp-text">{result.recommendation}</p>
                  <div>
                    <div className="mb-1.5 flex justify-between text-[11px] text-lp-faint">
                      <span>Composite index R = {Math.round(result.compositeScore)}</span>
                      <span>Hydraulic H = {Math.round(result.hydraulicScore)}</span>
                    </div>
                    <div className="flex h-2 overflow-hidden rounded-full bg-lp-ink/[0.05]">
                      {[['rain', '#4C8DFF'], ['forecast', '#7AAEFF'], ['soil', '#2EE6C5'], ['slope', '#64748B']].map(([k, c]) => (
                        <motion.div key={k} animate={{ width: `${contrib[k] || 0}%` }} style={{ background: c }} title={k} />
                      ))}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-lp-faint">
                      {[['Rain', '#4C8DFF'], ['Forecast', '#7AAEFF'], ['Soil', '#2EE6C5'], ['Slope', '#64748B']].map(([k, c]) => (
                        <span key={k} className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />{k}</span>
                      ))}
                      <span className="ml-auto">score = max(R, H)</span>
                    </div>
                  </div>
                </div>
              </div>

              <ZoneProfile zones={result.zones} />

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  [Waves, 'Peak river load', `${Math.round(load * 100)}%`],
                  [Timer, 'Wave to Sonprayag', `${result.zones[result.zones.length - 1]?.waveEtaMin ?? '—'} min`],
                  [Users, 'People exposed', (result.populationAtRisk || 0).toLocaleString('en-IN')],
                  [Truck, 'Rescue boats', res.rescueBoats ?? 0],
                ].map(([Icon, l, v]) => (
                  <div key={l} className="rounded-2xl border border-lp-ink/[0.06] bg-lp-ink/[0.02] p-3.5">
                    <div className="flex items-center gap-1.5 text-[11px] text-lp-faint"><Icon className="h-3 w-3" />{l}</div>
                    <div className="mt-1 font-mono text-[18px] tabular-nums text-lp-fg">{v}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </SpotlightCard>
      </Reveal>
    </section>
  );
}
