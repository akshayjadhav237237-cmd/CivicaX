/**
 * "How it works": five illustrated, animated scenes, all driven by the real hydrology engine.
 * The rain switch (drizzle on dry ground, monsoon storm, cloudburst on saturated ground) re-runs
 * the engine, and every scene reacts: soil saturation and curve number, the storm hydrograph,
 * the river stage at Rambara, and the alerts that go out.
 *
 * Each scene is drawn on a fixed 400×300 canvas, scaled evenly to its container, so the SVG
 * artwork and the HTML labels laid over it always stay in register.
 */
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, useScroll, useMotionValueEvent, useSpring, useReducedMotion } from 'framer-motion';
import { Satellite, Sprout, Mountain, Waves, Siren, CloudSun, MapPinned, Ship, Ambulance, Package, Bus, BellRing, ShieldCheck } from 'lucide-react';
import { RevealText, Reveal, LEVEL_STYLE } from './interactive';
import { runScenario } from './scenario';

const STEPS = [
  {
    icon: Satellite,
    kicker: '01 · Ingest',
    title: 'Five feeds, every ten minutes.',
    body: 'NASA GPM IMERG rainfall, SMAP soil moisture, the Open-Meteo forecast, SRTM terrain and OpenStreetMap waterways are pulled in parallel. Each input is graded observed, model, fallback or missing. A missing reading lowers confidence; it is never quietly made up.',
  },
  {
    icon: Sprout,
    kicker: '02 · Antecedent moisture',
    title: 'How thirsty is the ground?',
    body: 'Soil saturation and three days of rain set the antecedent wetness. The curve number moves between dry (CN-I) and saturated (CN-III) using Chow’s conversions, then gets steeper with the valley slope (Sharpley–Williams).',
  },
  {
    icon: Mountain,
    kicker: '03 · Runoff',
    title: 'Rain becomes river.',
    body: 'SCS curve-number runoff gives the depth that cannot soak in. For each micro-zone, Kirpich’s time of concentration and the SCS unit hydrograph turn that depth into a peak discharge, on top of monsoon baseflow.',
  },
  {
    icon: Waves,
    kicker: '04 · River hydraulics',
    title: 'Will the channel hold?',
    body: 'Manning’s equation sizes each reach’s bankfull capacity, and a compound-channel stage is solved for the incoming peak. Overflow at each zone is the stage minus its height above the bed. The flood wave is then routed reach by reach to estimate when it arrives downstream.',
  },
  {
    icon: Siren,
    kicker: '05 · Warn & dispatch',
    title: 'Street-level warnings, not just a number.',
    body: 'Scores cross 40 / 60 / 80 into Watch, High and Critical. Alerts fire only when a level changes and go to citizens in the affected streets. Responders and the district command get the resources sized for them: boats, ambulances, relief kits.',
  },
];

/** Engine scenarios. Each one is a full set of inputs, shown in the stage footer. */
const PRESETS = [
  { id: 'drizzle', label: 'Drizzle', rainMmHr: 4, soilMoisture: 0.18, past72hMm: 8 },
  { id: 'storm', label: 'Monsoon storm', rainMmHr: 20, soilMoisture: 0.3, past72hMm: 30 },
  { id: 'cloudburst', label: 'Cloudburst', rainMmHr: 60, soilMoisture: 0.44, past72hMm: 140 },
];

const INK = 'var(--lp-ink)';
const MUTED = 'var(--lp-muted)';
const FAINT = 'var(--lp-faint)';
const FG = 'var(--lp-fg)';
const HALO = { paintOrder: 'stroke', stroke: 'var(--lp-panel)', strokeWidth: 3, strokeLinejoin: 'round' };
const MONO = 'var(--font-mono)';

/** Fixed 400×300 drawing space, scaled evenly to the container width. */
function Canvas({ children }) {
  const ref = useRef(null);
  const [s, setS] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setS(el.clientWidth / 400);
    const ro = new ResizeObserver(([e]) => setS(e.contentRect.width / 400));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="relative aspect-[4/3] w-full select-none">
      <div className="absolute left-0 top-0 h-[300px] w-[400px] origin-top-left" style={{ transform: `scale(${s})` }}>
        {children}
      </div>
    </div>
  );
}

const Svg = ({ children }) => (
  <svg viewBox="0 0 400 300" width="400" height="300" className="absolute inset-0 overflow-visible" aria-hidden>{children}</svg>
);

function Pill({ className = '', style, children }) {
  return (
    <span className={`lp-glass inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-[3px] text-[9.5px] leading-none text-lp-text ${className}`} style={style}>
      {children}
    </span>
  );
}

function Rain({ x0, x1, y0, y1, count, reduce, color = '#7AAEFF' }) {
  const drops = useMemo(
    () => Array.from({ length: 48 }, (_, i) => ({ x: x0 + ((i * 53.7) % (x1 - x0)), d: 0.5 + ((i * 7) % 5) * 0.08, b: ((i * 13) % 10) / 10 })),
    [x0, x1],
  );
  if (reduce) return null;
  return drops.slice(0, count).map((p, i) => (
    <line key={i} x1={p.x} x2={p.x - 2} y1={y0} y2={y0 + 9} stroke={color} strokeWidth="1.3" strokeLinecap="round" opacity="0.75">
      <animateTransform attributeName="transform" type="translate" values={`0 0; -6 ${y1 - y0}`} dur={`${p.d}s`} begin={`${p.b}s`} repeatCount="indefinite" />
    </line>
  ));
}

/* ─────────────────────────── 01 · Ingest: data constellation ─────────────────────────── */

const FEEDS = [
  { id: 'gpm', name: 'NASA GPM IMERG', what: 'rainfall', q: 'observed', icon: Satellite, x: 76, y: 50, color: '#4C8DFF' },
  { id: 'smap', name: 'NASA SMAP', what: 'soil moisture', q: 'observed', icon: Satellite, x: 324, y: 50, color: '#14B8A6' },
  { id: 'om', name: 'Open-Meteo', what: '72 h forecast', q: 'model', icon: CloudSun, x: 68, y: 196, color: '#8B5CF6' },
  { id: 'srtm', name: 'SRTM 30 m', what: 'terrain', q: 'observed', icon: Mountain, x: 332, y: 196, color: '#F59E0B' },
  { id: 'osm', name: 'OpenStreetMap', what: 'waterways', q: 'observed', icon: MapPinned, x: 200, y: 268, color: '#22C55E' },
];
const CORE = { x: 200, y: 136 };

function VizIngest({ reduce }) {
  const id = useId();
  const curve = (f) => {
    const mx = (f.x + CORE.x) / 2;
    const my = (f.y + CORE.y) / 2 + (f.y < CORE.y ? 24 : -24);
    return `M${f.x} ${f.y} Q ${mx} ${my} ${CORE.x} ${CORE.y}`;
  };
  return (
    <Canvas>
      <Svg>
        <defs>
          <radialGradient id={`${id}-core`} cx="30%" cy="20%" r="90%">
            <stop offset="0" stopColor="#6EA2FF" />
            <stop offset="1" stopColor="#13B5A0" />
          </radialGradient>
          <radialGradient id={`${id}-halo`}>
            <stop offset="0" stopColor="#4C8DFF" stopOpacity="0.32" />
            <stop offset="1" stopColor="#4C8DFF" stopOpacity="0" />
          </radialGradient>
          <filter id={`${id}-glow`} x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="6" /></filter>
          {FEEDS.map((f) => (
            <linearGradient key={f.id} id={`${id}-l-${f.id}`} gradientUnits="userSpaceOnUse" x1={f.x} y1={f.y} x2={CORE.x} y2={CORE.y}>
              <stop offset="0" stopColor={f.color} stopOpacity="0.2" />
              <stop offset="1" stopColor={f.color} stopOpacity="0.95" />
            </linearGradient>
          ))}
        </defs>

        {/* Earth limb + atmosphere at the bottom */}
        <ellipse cx="200" cy="520" rx="330" ry="260" fill="#4C8DFF" opacity="0.05" />
        <ellipse cx="200" cy="530" rx="320" ry="250" fill="none" stroke="#4C8DFF" strokeOpacity="0.18" />
        <circle cx={CORE.x} cy={CORE.y} r="130" fill={`url(#${id}-halo)`} />

        {/* orbits */}
        <ellipse cx={CORE.x} cy={CORE.y} rx="150" ry="58" fill="none" stroke={INK} strokeOpacity="0.1" strokeDasharray="2 5" transform={`rotate(-8 ${CORE.x} ${CORE.y})`} />
        <ellipse cx={CORE.x} cy={CORE.y} rx="92" ry="36" fill="none" stroke={INK} strokeOpacity="0.09" strokeDasharray="2 5" transform={`rotate(12 ${CORE.x} ${CORE.y})`} />
        {!reduce && (
          <g transform={`rotate(-8 ${CORE.x} ${CORE.y})`}>
            <g>
              <rect x="-6" y="-3.5" width="12" height="7" rx="1.5" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="0.6" />
              <rect x="-18" y="-2.5" width="10" height="5" rx="0.6" fill="#3B7BFF" />
              <rect x="8" y="-2.5" width="10" height="5" rx="0.6" fill="#3B7BFF" />
              <animateMotion dur="14s" repeatCount="indefinite" path={`M ${CORE.x + 150} ${CORE.y} a 150 58 0 1 1 -300 0 a 150 58 0 1 1 300 0`} />
            </g>
          </g>
        )}

        {/* connectors + data packets */}
        {FEEDS.map((f, i) => (
          <g key={f.id}>
            <path id={`${id}-p-${f.id}`} d={curve(f)} fill="none" stroke={`url(#${id}-l-${f.id})`} strokeWidth="1.8" strokeLinecap="round" />
            {!reduce && [0, 1].map((k) => (
              <circle key={k} r="2.8" fill={f.color}>
                <animateMotion dur={`${2 + i * 0.2}s`} begin={`${k + i * 0.3}s`} repeatCount="indefinite">
                  <mpath href={`#${id}-p-${f.id}`} />
                </animateMotion>
                <animate attributeName="opacity" values="0;1;1;0" dur={`${2 + i * 0.2}s`} begin={`${k + i * 0.3}s`} repeatCount="indefinite" />
              </circle>
            ))}
          </g>
        ))}

        {/* engine core */}
        {!reduce && [0, 1, 2].map((k) => (
          <circle key={k} cx={CORE.x} cy={CORE.y} r="32" fill="none" stroke="#4C8DFF" strokeWidth="1.2">
            <animate attributeName="r" values="32;74" dur="3s" begin={`${k}s`} repeatCount="indefinite" />
            <animate attributeName="opacity" values="0.55;0" dur="3s" begin={`${k}s`} repeatCount="indefinite" />
          </circle>
        ))}
        <rect x={CORE.x - 32} y={CORE.y - 28} width="64" height="64" rx="19" fill="#4C8DFF" filter={`url(#${id}-glow)`} opacity="0.55" />
        <rect x={CORE.x - 32} y={CORE.y - 32} width="64" height="64" rx="19" fill={`url(#${id}-core)`} />
        <rect x={CORE.x - 32} y={CORE.y - 32} width="64" height="32" rx="19" fill="#fff" opacity="0.1" />
        <path d={`M${CORE.x - 19} ${CORE.y + 7} l11 -16 6.5 8.5 4 -5 10.5 12.5`} fill="none" stroke="#fff" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        <path d={`M${CORE.x - 8} ${CORE.y - 9} l -3 4.5 3 -1 3 1 Z`} fill="#fff" />
        <path d={`M${CORE.x - 17} ${CORE.y + 15} c4 -2.8 7 -2.8 11 0 s7 2.8 11 0 6 -2.4 8.6 -0.8`} fill="none" stroke="#fff" strokeOpacity="0.85" strokeWidth="2.6" strokeLinecap="round" />
        <text x={CORE.x} y={CORE.y + 50} textAnchor="middle" fontSize="7.5" letterSpacing="1.6" fill={FAINT} fontFamily={MONO} style={HALO}>HYDROLOGY ENGINE</text>
      </Svg>

      {FEEDS.map((f, i) => (
        <motion.div
          key={f.id}
          initial={{ opacity: 0, scale: 0.85 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.07 * i, type: 'spring', stiffness: 260, damping: 22 }}
          className="lp-glass absolute flex items-center gap-1.5 rounded-[10px] border py-1 pl-1 pr-2"
          style={{ left: f.x, top: f.y, x: '-50%', y: '-50%' }}
        >
          <span className="grid h-[22px] w-[22px] place-items-center rounded-[7px]" style={{ background: `${f.color}24`, color: f.color }}>
            <f.icon className="h-3 w-3" />
          </span>
          <span className="leading-[1.15]">
            <span className="block whitespace-nowrap text-[9.5px] font-medium text-lp-fg">{f.name}</span>
            <span className="block whitespace-nowrap text-[8px] text-lp-faint">{f.what} · <span className="font-mono uppercase">{f.q}</span></span>
          </span>
        </motion.div>
      ))}
    </Canvas>
  );
}

/* ─────────────────────────── 02 · Soil column + curve-number gauge ─────────────────────────── */

function VizSoil({ result, preset, reduce }) {
  const id = useId();
  const { wetness, curveNumber, amc, runoffPct } = result.runoff;
  const waterTop = 266 - Math.min(1, wetness) * 166;
  const cn = Math.min(100, Math.max(50, curveNumber));
  const angle = Math.PI * (1 - (cn - 50) / 50);
  const gx = 300;
  const gy = 166;
  const R = 64;
  const needle = { x: gx + Math.cos(angle) * (R - 12), y: gy - Math.sin(angle) * (R - 12) };
  const arc = `M ${gx - R} ${gy} A ${R} ${R} 0 0 1 ${gx + R} ${gy}`;
  const amcLabel = { I: 'dry', II: 'average', III: 'wet' }[amc] || amc;
  const runs = runoffPct > 5;

  return (
    <Canvas>
      <Svg>
        <defs>
          <clipPath id={`${id}-col`}><rect x="22" y="22" width="172" height="256" rx="22" /></clipPath>
          <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#475569" stopOpacity="0.5" /><stop offset="1" stopColor="#94A3B8" stopOpacity="0.12" /></linearGradient>
          <linearGradient id={`${id}-top`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5E4128" /><stop offset="1" stopColor="#4A321F" /></linearGradient>
          <linearGradient id={`${id}-sub`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#9C6F48" /><stop offset="1" stopColor="#7A5434" /></linearGradient>
          <linearGradient id={`${id}-rock`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6B7280" /><stop offset="1" stopColor="#475569" /></linearGradient>
          <linearGradient id={`${id}-water`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7DB4FF" stopOpacity="0.8" /><stop offset="0.12" stopColor="#3B82F6" stopOpacity="0.55" /><stop offset="1" stopColor="#1D4ED8" stopOpacity="0.6" /></linearGradient>
          <linearGradient id={`${id}-arc`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#22C55E" /><stop offset="0.55" stopColor="#EAB308" /><stop offset="1" stopColor="#EF4444" /></linearGradient>
          <pattern id={`${id}-grain`} width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="2" cy="3" r="0.8" fill="#000" fillOpacity="0.18" /><circle cx="6.5" cy="7" r="0.6" fill="#fff" fillOpacity="0.08" /></pattern>
        </defs>

        <g clipPath={`url(#${id}-col)`}>
          <rect x="22" y="22" width="172" height="78" fill={`url(#${id}-sky)`} />
          <g fill="#CBD5E1" opacity="0.9">
            <ellipse cx="78" cy="30" rx="34" ry="11" />
            <ellipse cx="104" cy="25" rx="26" ry="12" />
            <ellipse cx="140" cy="31" rx="30" ry="10" />
          </g>
          <Rain x0={34} x1={186} y0={36} y1={98} count={Math.round(4 + Math.min(1, preset.rainMmHr / 60) * 34)} reduce={reduce} />
          <rect x="22" y="100" width="172" height="64" fill={`url(#${id}-top)`} />
          <rect x="22" y="164" width="172" height="72" fill={`url(#${id}-sub)`} />
          <rect x="22" y="236" width="172" height="42" fill={`url(#${id}-rock)`} />
          <rect x="22" y="100" width="172" height="136" fill={`url(#${id}-grain)`} />
          {[[48, 122, 4], [96, 140, 3], [152, 128, 5], [72, 192, 6], [132, 206, 4], [172, 184, 3], [54, 222, 3]].map(([x, y, r], i) => (
            <ellipse key={i} cx={x} cy={y} rx={r * 1.3} ry={r} fill="#2B1C10" fillOpacity="0.35" />
          ))}
          <path d="M60 104 c 2 10 -4 16 0 26 M60 116 c 6 4 8 10 14 12 M150 104 c -3 12 4 18 -2 30 M150 118 c -6 4 -9 8 -14 9" stroke="#C9A27A" strokeOpacity="0.5" strokeWidth="1.1" fill="none" strokeLinecap="round" />
          <path d="M40 250 L 70 244 L 96 262 M128 240 L 150 258 L 186 250" stroke="#000" strokeOpacity="0.22" fill="none" />

          {/* saturation: groundwater rising through the column */}
          <motion.g initial={false} animate={{ y: waterTop - 100 }} transition={{ type: 'spring', stiffness: 36, damping: 14 }}>
            <path d="M 0 100 q 12 -4 24 0 t 24 0 t 24 0 t 24 0 t 24 0 t 24 0 t 24 0 t 24 0 t 24 0 t 24 0 V 300 H 0 Z" fill={`url(#${id}-water)`}>
              {!reduce && <animateTransform attributeName="transform" type="translate" values="0 0; -24 0" dur="2.4s" repeatCount="indefinite" />}
            </path>
          </motion.g>

          <path d="M22 104 V 99 q 3 -7 6 0 q 3 -5 6 0 q 3 -8 6 0 q 3 -6 6 0 q 3 -7 6 0 q 3 -5 6 0 q 3 -8 6 0 q 3 -6 6 0 q 3 -7 6 0 q 3 -5 6 0 q 3 -8 6 0 q 3 -6 6 0 q 3 -7 6 0 q 3 -5 6 0 q 3 -8 6 0 q 3 -6 6 0 q 3 -7 6 0 q 3 -5 6 0 q 3 -8 6 0 q 3 -6 6 0 q 3 -7 6 0 q 3 -5 6 0 q 3 -8 6 0 q 3 -6 6 0 q 3 -7 6 0 q 3 -5 6 0 q 3 -8 6 0 q 3 -6 6 0 q 3 -7 6 0 V 104 Z" fill="#3F8A3F" />

          {!reduce && [58, 108, 158].map((x, i) => (
            <path key={x} d={`M${x} 112 v 24 m -5 -6 l 5 6 5 -6`} stroke="#BFDBFE" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round">
              <animate attributeName="opacity" values="0;1;0" dur="1.8s" begin={`${i * 0.4}s`} repeatCount="indefinite" />
            </path>
          ))}
          {[['TOPSOIL', 156], ['SUBSOIL', 228], ['BEDROCK', 270]].map(([l, y]) => (
            <text key={l} x="32" y={y} fontSize="7.5" letterSpacing="1.2" fill="#fff" fillOpacity="0.65" fontFamily={MONO}>{l}</text>
          ))}
        </g>
        <rect x="22" y="22" width="172" height="256" rx="22" fill="none" stroke={INK} strokeOpacity="0.12" />

        {/* surface runoff once the ground stops absorbing */}
        <motion.g initial={false} animate={{ opacity: runs ? 1 : 0.18 }}>
          <path d="M 150 96 C 176 92, 196 96, 222 108" stroke="#4C8DFF" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeDasharray="5 5">
            {!reduce && runs && <animate attributeName="stroke-dashoffset" values="20;0" dur="0.7s" repeatCount="indefinite" />}
          </path>
          <path d="M 214 102 l 8 6 -9 4" stroke="#4C8DFF" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <text x="204" y="126" fontSize="9" fill="#4C8DFF" fontWeight="600" style={HALO}>runoff</text>
        </motion.g>

        {/* curve-number gauge */}
        <path d={arc} stroke={INK} strokeOpacity="0.07" strokeWidth="16" fill="none" strokeLinecap="round" />
        <path d={arc} stroke={`url(#${id}-arc)`} strokeWidth="6" fill="none" strokeLinecap="round" />
        {[50, 60, 70, 80, 90, 100].map((v) => {
          const a = Math.PI * (1 - (v - 50) / 50);
          return (
            <g key={v}>
              <line x1={gx + Math.cos(a) * (R + 10)} y1={gy - Math.sin(a) * (R + 10)} x2={gx + Math.cos(a) * (R + 15)} y2={gy - Math.sin(a) * (R + 15)} stroke={INK} strokeOpacity="0.3" />
              <text x={gx + Math.cos(a) * (R + 24)} y={gy - Math.sin(a) * (R + 24) + 3} fontSize="8" textAnchor="middle" fill={FAINT} fontFamily={MONO}>{v}</text>
            </g>
          );
        })}
        <motion.line x1={gx} y1={gy} initial={false} animate={{ x2: needle.x, y2: needle.y }} transition={{ type: 'spring', stiffness: 60, damping: 12 }} stroke={FG} strokeWidth="3" strokeLinecap="round" />
        <circle cx={gx} cy={gy} r="7" fill={FG} />
        <circle cx={gx} cy={gy} r="2.8" fill="#4C8DFF" />
        <text x={gx} y={gy + 34} textAnchor="middle" fontSize="26" fontWeight="600" fill={FG} fontFamily={MONO}>{curveNumber.toFixed(1)}</text>
        <text x={gx} y={gy + 48} textAnchor="middle" fontSize="7.5" letterSpacing="1.6" fill={FAINT} fontFamily={MONO}>CURVE NUMBER</text>
      </Svg>
      <div className="absolute bottom-[14px] right-[12px] flex w-[166px] flex-col items-stretch gap-1.5">
        <Pill className="justify-between"><span>soil wetness</span><b className="font-mono font-medium text-lp-fg">{Math.round(wetness * 100)}%</b></Pill>
        <Pill className="justify-between"><span>AMC {amc}</span><b className="font-medium text-lp-fg">{amcLabel}</b></Pill>
        <Pill className="justify-between"><span>storm that runs off</span><b className="font-mono font-medium text-lp-fg">{Math.round(runoffPct)}%</b></Pill>
      </div>
    </Canvas>
  );
}

/* ─────────────────────────── 03 · Runoff: hillslopes + storm hydrograph ─────────────────────────── */

const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')}` : `${Math.round(m)} min`);

function VizRunoff({ result, preset, reduce }) {
  const id = useId();
  const zone = result.zones.find((z) => z.code === 'C') || result.zones[0];
  const { peakDischargeM3s: qp, baseflowM3s: qb, timeToPeakMin: tp, capacityM3s: cap } = zone;
  const tMax = Math.max(tp * 3.2, 240);
  const qMax = Math.max(qp, cap) * 1.2;
  const X = (t) => 40 + (t / tMax) * 340;
  const Y = (q) => 262 - (q / qMax) * 140;
  const line = useMemo(() => {
    const pts = Array.from({ length: 81 }, (_, i) => {
      const t = (i / 80) * tMax;
      const r = t / tp;
      const q = qb + (qp - qb) * Math.pow(r * Math.exp(1 - r), 3.7);
      return `${i ? 'L' : 'M'}${(40 + (t / tMax) * 340).toFixed(1)} ${(262 - (q / qMax) * 140).toFixed(1)}`;
    });
    return pts.join(' ');
  }, [qp, qb, tp, tMax, qMax]);
  const area = `${line} L 380 262 L 40 262 Z`;
  const over = qp > cap;
  const bars = [0.3, 0.55, 0.85, 1, 0.7, 0.45, 0.25];
  const rainScale = Math.min(1, preset.rainMmHr / 60);

  return (
    <Canvas>
      <Svg>
        <defs>
          <linearGradient id={`${id}-a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4C8DFF" stopOpacity="0.5" /><stop offset="1" stopColor="#4C8DFF" stopOpacity="0.03" /></linearGradient>
          <linearGradient id={`${id}-h1`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3F8A3F" stopOpacity="0.5" /><stop offset="1" stopColor="#3F8A3F" stopOpacity="0" /></linearGradient>
          <linearGradient id={`${id}-h2`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#64748B" stopOpacity="0.45" /><stop offset="1" stopColor="#64748B" stopOpacity="0" /></linearGradient>
          <clipPath id={`${id}-over`}><rect x="0" y="0" width="400" height={Y(cap)} /></clipPath>
          <filter id={`${id}-g`} x="-200%" y="-200%" width="500%" height="500%"><feGaussianBlur stdDeviation="4" /></filter>
        </defs>

        {/* the catchment behind the chart */}
        <path d="M0 150 L 54 66 L 92 100 L 146 46 L 214 124 L 252 96 L 330 150 Z" fill={`url(#${id}-h2)`} />
        <path d="M146 46 L134 58 L140 55 L146 60 L152 55 L156.5 58 Z M54 66 L47.6 76 L52 73.5 L56 77 L61 73.5 L65.2 76 Z" fill="#fff" fillOpacity="0.9" />
        <path d="M0 162 L 38 118 L 90 140 L 138 98 L 196 150 L 248 128 L 320 162 Z" fill={`url(#${id}-h1)`} />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path key={i} d={`M ${26 + i * 46} ${150 - (i % 2) * 8} l 4 -9 4 9 Z`} fill="#2F6B3A" opacity="0.55" />
        ))}
        {[['M146 52 C 158 86, 148 110, 186 140', 0], ['M56 72 C 66 98, 88 112, 118 134', 0.4], ['M250 102 C 240 118, 226 128, 208 142', 0.8]].map(([d, b]) => (
          <path key={d} d={d} stroke="#4C8DFF" strokeWidth={1.2 + rainScale * 1.4} fill="none" strokeDasharray="4 6" strokeLinecap="round" opacity="0.9">
            {!reduce && <animate attributeName="stroke-dashoffset" values="20;0" dur={`${1.2 - rainScale * 0.6}s`} begin={`${b}s`} repeatCount="indefinite" />}
          </path>
        ))}

        {/* hyetograph, hanging from the top */}
        <line x1="270" x2="384" y1="16" y2="16" stroke={INK} strokeOpacity="0.15" />
        {bars.map((h, i) => (
          <motion.rect key={i} x={272 + i * 16} y={16} width="11" rx="3" fill="#4C8DFF" opacity="0.85"
            initial={false} animate={{ height: 4 + h * (0.15 + rainScale * 0.85) * 56 }} transition={{ type: 'spring', stiffness: 90, damping: 14, delay: i * 0.03 }} />
        ))}
        <text x="384" y="11" fontSize="7.5" textAnchor="end" fill={FAINT} fontFamily={MONO} letterSpacing="1">RAIN {preset.rainMmHr} MM/H</text>

        {/* hydrograph */}
        <line x1="40" x2="380" y1="262" y2="262" stroke={INK} strokeOpacity="0.2" />
        <motion.path key={`a-${preset.id}`} d={area} fill={`url(#${id}-a)`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.7, delay: 0.3 }} />
        {over && <path d={area} fill="#EF4444" fillOpacity="0.32" clipPath={`url(#${id}-over)`} />}
        <motion.path key={`l-${preset.id}`} d={line} fill="none" stroke="#4C8DFF" strokeWidth="2.4" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: 'easeInOut' }} />
        <line x1="40" x2="380" y1={Y(cap)} y2={Y(cap)} stroke="#EF4444" strokeDasharray="5 4" strokeOpacity="0.85" />
        <text x="378" y={Y(cap) - 5} fontSize="8" textAnchor="end" fill="#EF4444" fontFamily={MONO} style={HALO}>bankfull capacity · {Math.round(cap)} m³/s</text>
        <circle cx={X(tp)} cy={Y(qp)} r="8" fill="#4C8DFF" opacity="0.55" filter={`url(#${id}-g)`} />
        <circle cx={X(tp)} cy={Y(qp)} r="4.2" fill="#fff" stroke="#4C8DFF" strokeWidth="2.4" />
        <line x1={X(tp)} x2={X(tp)} y1={Y(qp) + 6} y2="262" stroke={INK} strokeOpacity="0.25" strokeDasharray="2 4" />
        <text x={X(tp)} y="275" fontSize="8" textAnchor="middle" fill={MUTED} fontFamily={MONO}>peak in {fmtMin(tp)}</text>
        <text x="40" y="275" fontSize="8" fill={FAINT} fontFamily={MONO}>now</text>
        <text x="380" y="275" fontSize="8" textAnchor="end" fill={FAINT} fontFamily={MONO}>+{fmtMin(tMax)}</text>
      </Svg>
      <div className="lp-glass absolute left-[12px] top-[12px] w-[138px] rounded-[12px] border px-2.5 py-2 leading-snug">
        <div className="font-mono text-[7.5px] uppercase tracking-[0.14em] text-lp-faint">Zone C · Rambara</div>
        <div className="mt-1 text-[9.5px] text-lp-text"><b className="font-mono text-[16px] font-semibold text-lp-fg">{Math.round(qp).toLocaleString('en-IN')}</b> m³/s peak</div>
        <div className="mt-0.5 text-[9px] text-lp-muted">{result.runoff.runoffMm.toFixed(1)} mm of {result.runoff.stormDepthMm} mm runs off</div>
        <div className={`mt-0.5 text-[9px] font-medium ${over ? 'text-red-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
          {over ? `${Math.round((qp / cap) * 100)}% of channel capacity` : 'stays inside the channel'}
        </div>
      </div>
    </Canvas>
  );
}

/* ─────────────────────────── 04 · Hydraulics: river cross-section ─────────────────────────── */

function House({ x, y, wet, reduce }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {wet && (
        <circle cx="8" cy="-8" r="15" fill="#EF4444" opacity="0.25">
          {!reduce && <animate attributeName="opacity" values="0.08;0.4;0.08" dur="1.4s" repeatCount="indefinite" />}
        </circle>
      )}
      <rect x="0" y="-12" width="16" height="12" rx="1.5" fill="#EADFCC" />
      <path d="M-2.5 -11.5 L 8 -21 L 18.5 -11.5 Z" fill="#B65A3F" />
      <rect x="6" y="-7" width="4" height="7" fill="#7C5A3C" />
      <rect x="2" y="-9.5" width="3" height="3" fill="#FCD34D" opacity="0.9" />
    </g>
  );
}

function Tree({ x, y, s = 1 }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="-1.2" y="-6" width="2.4" height="6" fill="#6B4A2E" />
      <path d="M0 -24 L 8 -5 L -8 -5 Z" fill="#2F6B3A" />
      <path d="M0 -31 L 6 -15 L -6 -15 Z" fill="#3F8A4A" />
    </g>
  );
}

const VALLEY_AIR = 'M0 0 L 400 0 L 400 92 L 352 108 L 310 170 L 270 178 L 250 178 L 240 250 L 160 250 L 150 178 L 130 178 L 90 170 L 48 108 L 0 92 Z';
const VALLEY_GROUND = 'M0 92 L 48 108 L 90 170 L 130 178 L 150 178 L 160 250 L 240 250 L 250 178 L 270 178 L 310 170 L 352 108 L 400 92 L 400 300 L 0 300 Z';

function VizChannel({ result, reduce }) {
  const id = useId();
  const zone = result.zones.find((z) => z.code === 'C') || result.zones[0];
  const { stageM, bankfullDepthM, overbankM, velocityMs } = zone;
  const BED = 250;
  const BANK = 178;
  const pxPerM = (BED - BANK) / bankfullDepthM;
  const stageY = Math.max(100, BED - stageM * pxPerM);
  const over = overbankM > 0.02;
  const muddy = stageM / bankfullDepthM > 0.7;
  const spring = { type: 'spring', stiffness: 28, damping: 12 };

  return (
    <Canvas>
      <Svg>
        <defs>
          <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#64748B" stopOpacity="0.28" /><stop offset="1" stopColor="#94A3B8" stopOpacity="0.04" /></linearGradient>
          <linearGradient id={`${id}-earth`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8A6A4A" /><stop offset="0.5" stopColor="#5E4430" /><stop offset="1" stopColor="#2E2117" /></linearGradient>
          <pattern id={`${id}-silt`} width="14" height="12" patternUnits="userSpaceOnUse"><circle cx="3" cy="4" r="1" fill="#C9A27A" fillOpacity="0.55" /><circle cx="10" cy="9" r="0.8" fill="#C9A27A" fillOpacity="0.4" /></pattern>
          <linearGradient id={`${id}-w`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={muddy ? '#6F93B8' : '#5B9BFF'} stopOpacity="0.95" />
            <stop offset="0.3" stopColor={muddy ? '#4A6584' : '#2F6FEA'} stopOpacity="0.95" />
            <stop offset="1" stopColor={muddy ? '#2C3B4F' : '#1E3A8A'} stopOpacity="0.98" />
          </linearGradient>
          <clipPath id={`${id}-air`}><path d={VALLEY_AIR} /></clipPath>
          <clipPath id={`${id}-gnd`}><path d={VALLEY_GROUND} /></clipPath>
          <pattern id={`${id}-grain`} width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="2" cy="3" r="0.9" fill="#000" fillOpacity="0.16" /><circle cx="7" cy="8" r="0.7" fill="#fff" fillOpacity="0.07" /></pattern>
        </defs>
        <rect width="400" height="300" fill={`url(#${id}-sky)`} />
        <path d="M0 92 L 40 46 L 70 70 L 112 22 L 150 60 L 186 38 L 230 72 L 270 30 L 318 66 L 356 40 L 400 76 V 92 Z" fill="#94A3B8" opacity="0.28" />
        <path d="M112 22 L103 32 L108 29.5 L113 33 L118 29.5 L122 32 Z M270 30 L260.5 40 L266 37 L271 41 L277 37 L283 40 Z" fill="#fff" fillOpacity="0.9" />
        <Rain x0={10} x1={390} y0={0} y1={96} count={Math.round(6 + Math.min(1, stageM / 4.5) * 30)} reduce={reduce} />

        {/* staff gauge in the channel, read through the water */}
        <g>
          <rect x="224" y={BED - 5 * pxPerM} width="9" height={5 * pxPerM} rx="1.5" fill="#F8FAFC" />
          {Array.from({ length: 11 }).map((_, i) => (
            <line key={i} x1="224" x2={i % 2 === 0 ? 233 : 229} y1={BED - i * 0.5 * pxPerM} y2={BED - i * 0.5 * pxPerM} stroke="#DC2626" strokeOpacity="0.8" />
          ))}
        </g>

        {/* water up to the engine's computed stage */}
        <g clipPath={`url(#${id}-air)`}>
          <motion.g initial={false} animate={{ y: stageY }} transition={spring}>
            <rect x="-20" y="0" width="440" height="300" fill={`url(#${id}-w)`} />
            {muddy && <rect x="-20" y="4" width="440" height="296" fill={`url(#${id}-silt)`} />}
            <rect x="-20" y="0" width="440" height="1.6" fill="#E0F2FE" fillOpacity="0.85" />
            <path d="M -40 0 q 10 -3.5 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 t 20 0 V 5 H -40 Z" fill="#fff" fillOpacity="0.45">
              {!reduce && <animateTransform attributeName="transform" type="translate" values="0 0; 40 0" dur={`${Math.max(0.6, 3 - velocityMs * 0.3)}s`} repeatCount="indefinite" />}
            </path>
            {over && !reduce && [120, 170, 230, 284].map((x, i) => (
              <circle key={x} cx={x} cy="4" r="2" fill="#fff" opacity="0.5">
                <animate attributeName="cx" values={`${x};${x + 30}`} dur="1.4s" begin={`${i * 0.3}s`} repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.6;0" dur="1.4s" begin={`${i * 0.3}s`} repeatCount="indefinite" />
              </circle>
            ))}
          </motion.g>
        </g>

        <path d={VALLEY_GROUND} fill={`url(#${id}-earth)`} />
        <path d={VALLEY_GROUND} fill={`url(#${id}-grain)`} />
        <g clipPath={`url(#${id}-gnd)`}>
          {[132, 160, 212, 268].map((y, i) => (
            <path key={y} d={`M0 ${y + 4} Q 100 ${y - 6} 200 ${y + (i % 2 ? 6 : 2)} T 400 ${y}`} stroke="#000" strokeOpacity="0.16" fill="none" />
          ))}
        </g>
        <path d="M0 92 L 48 108 L 90 170 L 130 178 L 150 178 M 250 178 L 270 178 L 310 170 L 352 108 L 400 92" stroke="#3F8A3F" strokeWidth="4" fill="none" strokeLinejoin="round" strokeLinecap="round" />
        <path d="M160 250 L 240 250" stroke="#8A8F98" strokeWidth="3" strokeLinecap="round" opacity="0.6" />
        <Tree x={24} y={98} s={0.85} /><Tree x={64} y={134} s={1.05} /><Tree x={340} y={118} s={1} /><Tree x={376} y={98} s={0.85} />
        <House x={98} y={173} wet={over} reduce={reduce} /><House x={120} y={178} wet={over} reduce={reduce} />
        <House x={266} y={178} wet={over} reduce={reduce} /><House x={288} y={173} wet={over} reduce={reduce} />

        {!reduce && [176, 196, 216].map((x, i) => (
          <text key={x} x={x} y="238" fontSize="11" fill="#fff" textAnchor="middle" opacity="0.5">
            ››
            <animate attributeName="opacity" values="0.15;0.85;0.15" dur={`${Math.max(0.5, 1.6 - velocityMs * 0.1)}s`} begin={`${i * 0.18}s`} repeatCount="indefinite" />
          </text>
        ))}
        <line x1="126" x2="274" y1={BANK} y2={BANK} stroke="#EF4444" strokeDasharray="4 4" strokeOpacity="0.95" />
        <text x="274" y={BANK + 14} fontSize="8" fill="#FCA5A5" fontFamily={MONO}>bankfull · {bankfullDepthM.toFixed(1)} m</text>
        <motion.g initial={false} animate={{ y: stageY }} transition={spring}>
          <path d="M 244 0 l 8 -5 v 10 Z" fill={over ? '#EF4444' : '#fff'} />
        </motion.g>
        <text x="200" y="290" fontSize="8.5" textAnchor="middle" fill="#fff" fillOpacity="0.8" fontFamily={MONO}>Q = (1/n) · A · R^⅔ · S^½</text>
      </Svg>
      <div className="absolute left-1/2 top-[12px] flex -translate-x-1/2 flex-col items-center gap-1.5">
        <div className="flex gap-1.5">
          <Pill>Rambara stage <b className="font-mono font-medium text-lp-fg">{stageM.toFixed(2)} m</b></Pill>
          <Pill>velocity <b className="font-mono font-medium text-lp-fg">{velocityMs.toFixed(1)} m/s</b></Pill>
        </div>
        <AnimatePresence>
          {over && (
            <motion.span initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className="rounded-full bg-red-500/90 px-2 py-[3px] text-[9.5px] font-medium leading-none text-white shadow-lg shadow-red-500/30">
              over the banks by {overbankM.toFixed(2)} m
            </motion.span>
          )}
        </AnimatePresence>
      </div>
    </Canvas>
  );
}

/* ─────────────────────────── 05 · Warn & dispatch: valley map + phone ─────────────────────────── */

const MAP_ZONES = [
  { code: 'A', name: 'Kedarnath', x: 52, y: 46 },
  { code: 'B', name: 'Temple', x: 80, y: 74 },
  { code: 'C', name: 'Rambara', x: 104, y: 128 },
  { code: 'D', name: 'Gaurikund', x: 146, y: 182 },
  { code: 'E', name: 'Sonprayag', x: 184, y: 238 },
];
const ZONE_NAME = Object.fromEntries(MAP_ZONES.map((m) => [m.code, m.name]));
const RANK = { green: 0, yellow: 1, orange: 2, red: 3 };
const RIVER = 'M 36 24 C 64 56, 74 92, 104 128 S 136 166, 146 182 S 170 222, 196 280';

function VizAlerts({ result, reduce }) {
  const id = useId();
  const byCode = Object.fromEntries(result.zones.map((z) => [z.code, z]));
  const alerts = result.zones
    .filter((z) => z.level !== 'green')
    .sort((a, b) => RANK[b.level] - RANK[a.level] || b.loadRatio - a.loadRatio)
    .slice(0, 3);
  const worst = alerts[0];
  const target = worst ? MAP_ZONES.find((m) => m.code === worst.code) : null;
  const res = result.resourcesNeeded || {};
  const fmt = (n) => Number(n).toLocaleString('en-IN');
  const resources = [
    [Ship, res.rescueBoats, 'rescue boats'],
    [Ambulance, res.ambulances, 'ambulances'],
    [Bus, res.evacuationBuses, 'evacuation buses'],
    [Package, res.reliefKits, 'relief kits'],
  ].filter(([, n]) => n > 0);

  return (
    <Canvas>
      <Svg>
        <defs>
          <linearGradient id={`${id}-map`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3F8A3F" stopOpacity="0.12" /><stop offset="1" stopColor="#64748B" stopOpacity="0.06" /></linearGradient>
          <filter id={`${id}-g`} x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="5" /></filter>
          <clipPath id={`${id}-clip`}><rect x="10" y="10" width="228" height="280" rx="20" /></clipPath>
        </defs>
        <rect x="10" y="10" width="228" height="280" rx="20" fill="var(--lp-panel)" />
        <rect x="10" y="10" width="228" height="280" rx="20" fill={`url(#${id}-map)`} stroke={INK} strokeOpacity="0.1" />
        <g clipPath={`url(#${id}-clip)`}>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <path key={i} d={`M -10 ${20 + i * 42} C 60 ${i * 44}, 140 ${60 + i * 36}, 250 ${30 + i * 42}`} stroke={INK} strokeOpacity="0.07" fill="none" />
          ))}
          {[[200, 60], [214, 110], [36, 190], [60, 250], [196, 150]].map(([x, y], i) => (
            <path key={i} d={`M ${x} ${y} l 5 -11 5 11 Z`} fill="#3F8A3F" opacity="0.4" />
          ))}
          <path d={RIVER} stroke="#4C8DFF" strokeOpacity="0.28" strokeWidth="10" fill="none" strokeLinecap="round" />
          <path d={RIVER} stroke="#4C8DFF" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeDasharray="6 8">
            {!reduce && <animate attributeName="stroke-dashoffset" values="28;0" dur="1.1s" repeatCount="indefinite" />}
          </path>
          {/* road from the district HQ to the worst zone, with responders on it */}
          <path id={`${id}-road`} d={`M 222 270 C 214 240, 196 214, ${target ? target.x + 12 : 170} ${target ? target.y + 8 : 200}`} stroke={INK} strokeOpacity="0.28" strokeWidth="1.4" strokeDasharray="3 4" fill="none" />
          <g transform="translate(222 270)">
            <rect x="-8" y="-8" width="16" height="16" rx="4" fill="var(--lp-panel)" stroke={INK} strokeOpacity="0.3" />
            <path d="M -4 3 V -2 L 0 -5 L 4 -2 V 3 Z" fill={INK} fillOpacity="0.55" />
          </g>
          {target && !reduce && [0, 1.3].map((b) => (
            <g key={b}>
              <circle r="6.5" fill="var(--lp-panel)" stroke="#4C8DFF" strokeWidth="1.6" />
              <path d="M -2.5 0 h 5 M 0 -2.5 v 5" stroke="#EF4444" strokeWidth="1.6" />
              <animateMotion dur="2.6s" begin={`${b}s`} repeatCount="indefinite"><mpath href={`#${id}-road`} /></animateMotion>
            </g>
          ))}
          {MAP_ZONES.map((m) => {
            const z = byCode[m.code];
            const s = LEVEL_STYLE[z?.level] || LEVEL_STYLE.green;
            const hot = z && z.level !== 'green';
            return (
              <g key={m.code}>
                {hot && <circle cx={m.x} cy={m.y} r="13" fill={s.color} opacity="0.55" filter={`url(#${id}-g)`} />}
                {hot && !reduce && (
                  <circle cx={m.x} cy={m.y} r="8" fill="none" stroke={s.color} strokeWidth="1.5">
                    <animate attributeName="r" values="8;22" dur="1.8s" repeatCount="indefinite" />
                    <animate attributeName="opacity" values="0.8;0" dur="1.8s" repeatCount="indefinite" />
                  </circle>
                )}
                <circle cx={m.x} cy={m.y} r="8" fill={s.color} stroke="#fff" strokeWidth="2" />
                <text x={m.x} y={m.y + 3} fontSize="8" fontWeight="700" textAnchor="middle" fill="#fff">{m.code}</text>
                <text x={m.x + 13} y={m.y + 3.2} fontSize="8.5" fill={MUTED} style={HALO}>{m.name}</text>
              </g>
            );
          })}
        </g>
      </Svg>

      {/* phone */}
      <div className="absolute right-[6px] top-[8px] h-[284px] w-[150px] rounded-[26px] border-[4px] border-slate-900 bg-[linear-gradient(165deg,#1D4ED8_0%,#0F172A_52%,#0F766E_100%)] p-[7px] shadow-[0_24px_50px_-20px_rgba(2,6,23,0.6)]">
        <div className="mx-auto h-[10px] w-[44px] rounded-full bg-black/70" />
        <div className="mt-2 text-center font-mono text-[20px] font-medium leading-none text-white/95">9:41</div>
        <div className="mt-1 text-center text-[7.5px] text-white/55">Rudraprayag district</div>
        <div className="mt-2.5 space-y-1.5">
          <AnimatePresence mode="popLayout" initial={false}>
            {alerts.length ? alerts.map((z, i) => {
              const s = LEVEL_STYLE[z.level];
              const place = ZONE_NAME[z.code] || z.name;
              return (
                <motion.div
                  key={`${z.code}-${z.level}`}
                  layout
                  initial={{ opacity: 0, y: -16, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  transition={{ delay: 0.2 + i * 0.3, type: 'spring', stiffness: 260, damping: 22 }}
                  className="rounded-[11px] bg-white/95 px-2 py-1.5 text-slate-900 shadow-lg"
                >
                  <div className="flex items-center gap-1 text-[7px] font-semibold uppercase tracking-wide text-slate-500">
                    <BellRing className="h-2.5 w-2.5" style={{ color: s.color }} /> CivicaX · now
                  </div>
                  <div className="mt-0.5 text-[9px] font-semibold leading-tight" style={{ color: s.color }}>{s.label} · {place}</div>
                  <div className="text-[8px] leading-tight text-slate-600">
                    {z.depthAtZoneM > 0.05
                      ? `Water ${z.depthAtZoneM.toFixed(1)} m deep in the streets.`
                      : `River at ${Math.round(z.loadRatio * 100)}% of capacity.`}
                    {z.waveEtaMin > 0 ? ` Flood wave in ${z.waveEtaMin} min.` : ' Move to higher ground.'}
                  </div>
                </motion.div>
              );
            }) : (
              <motion.div key="calm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="flex flex-col items-center gap-1 rounded-[11px] bg-white/12 px-2 py-3 text-center text-[8.5px] text-white/85">
                <ShieldCheck className="h-4 w-4 text-emerald-300" />
                All five zones normal.<br />No alert sent.
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="absolute bottom-[18px] left-[20px] flex flex-col items-start gap-1">
        {resources.length ? resources.map(([I, n, l]) => (
          <Pill key={l}><I className="h-2.5 w-2.5 text-lp-accent" /><b className="font-mono font-medium text-lp-fg">{fmt(n)}</b> {l}</Pill>
        )) : <Pill><ShieldCheck className="h-2.5 w-2.5 text-emerald-500" /> no dispatch needed</Pill>}
      </div>
    </Canvas>
  );
}

/* ─────────────────────────── stage + section ─────────────────────────── */

const VIZ = [VizIngest, VizSoil, VizRunoff, VizChannel, VizAlerts];

function PresetSwitch({ preset, setPreset, layoutId }) {
  return (
    <div className="flex rounded-full border border-lp-ink/10 bg-lp-ink/[0.03] p-0.5" role="radiogroup" aria-label="Rain scenario">
      {PRESETS.map((p) => {
        const on = preset.id === p.id;
        return (
          <button key={p.id} type="button" role="radio" aria-checked={on} onClick={() => setPreset(p)}
            className={`relative rounded-full px-2.5 py-1 text-[11.5px] transition-colors ${on ? 'text-lp-bg' : 'text-lp-muted hover:text-lp-fg'}`}>
            {on && <motion.span layoutId={layoutId} className="absolute inset-0 rounded-full bg-lp-fg" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
            <span className="relative">{p.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function StageFooter({ preset, result }) {
  const lvl = LEVEL_STYLE[result.level] || LEVEL_STYLE.green;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 font-mono text-[10px] text-lp-faint">
      <span>engine run · {preset.rainMmHr} mm/h · soil {Math.round(preset.soilMoisture * 100)}% · {preset.past72hMm} mm in 72 h</span>
      <span className="flex items-center gap-1.5">
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: lvl.color }} />
        basin {lvl.label.toLowerCase()} · score {Math.round(result.score)}
      </span>
    </div>
  );
}

function Stage({ active, preset, setPreset, result, reduce }) {
  const Viz = VIZ[active];
  const Icon = STEPS[active].icon;
  return (
    <div className="lp-stage relative overflow-hidden rounded-[28px] border p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2.5 text-[13px] text-lp-text">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-lp-accent/12 text-lp-accent"><Icon className="h-4 w-4" /></span>
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={active} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
              {STEPS[active].kicker}
            </motion.span>
          </AnimatePresence>
        </span>
        <PresetSwitch preset={preset} setPreset={setPreset} layoutId="rain-preset" />
      </div>
      <div className="overflow-hidden rounded-[18px] border border-lp-ink/[0.06] bg-lp-ink/[0.015]">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={active} initial={{ opacity: 0, scale: 0.98, filter: 'blur(6px)' }} animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }} exit={{ opacity: 0, scale: 1.01, filter: 'blur(6px)' }} transition={{ duration: 0.32 }}>
            <Viz result={result} preset={preset} reduce={reduce} />
          </motion.div>
        </AnimatePresence>
      </div>
      <StageFooter preset={preset} result={result} />
    </div>
  );
}

export function PipelineScroll() {
  const ref = useRef(null);
  const reduce = useReducedMotion();
  const [active, setActive] = useState(0);
  const [preset, setPreset] = useState(PRESETS[1]);
  const result = useMemo(
    () => runScenario({ rainMmHr: preset.rainMmHr, soilMoisture: preset.soilMoisture, past72hMm: preset.past72hMm }),
    [preset],
  );
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 60%', 'end 60%'] });
  const bar = useSpring(scrollYProgress, { stiffness: 120, damping: 24 });
  useMotionValueEvent(scrollYProgress, 'change', (v) => setActive(Math.min(STEPS.length - 1, Math.max(0, Math.floor(v * STEPS.length)))));

  return (
    <section id="how" className="relative border-y border-lp-ink/[0.06] bg-lp-bg2">
      <div className="mx-auto max-w-[1240px] px-5 pt-28 sm:px-8 md:pt-36">
        <Reveal><div className="eyebrow text-signal-400">How it works</div></Reveal>
        <h2 className="mt-4 max-w-[820px] text-[clamp(2rem,4.5vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.03em] text-lp-fg">
          <RevealText text="From a raindrop over Kedarnath to a warning on a street in Sonprayag." serifWords={['raindrop', 'warning']} />
        </h2>
        <Reveal delay={0.1}>
          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-4">
            <p className="max-w-[560px] text-[16px] leading-relaxed text-lp-muted">
              Each scene below is computed live by the same engine that runs in production. Switch the storm and watch every step react.
            </p>
            <div className="md:hidden"><PresetSwitch preset={preset} setPreset={setPreset} layoutId="rain-preset-m" /></div>
          </div>
        </Reveal>
      </div>

      <div ref={ref} className="mx-auto grid max-w-[1240px] gap-10 px-5 pb-28 sm:px-8 md:grid-cols-[1.12fr_1fr] md:pb-36">
        <div className="hidden md:block">
          <div className="sticky top-24 mt-14">
            <Stage active={active} preset={preset} setPreset={setPreset} result={result} reduce={reduce} />
            <div className="mt-4 h-[3px] overflow-hidden rounded-full bg-lp-ink/[0.06]">
              <motion.div className="h-full origin-left bg-gradient-to-r from-azure-500 to-signal-400" style={{ scaleX: bar }} />
            </div>
          </div>
        </div>

        <div className="relative md:pt-14">
          <div aria-hidden className="absolute bottom-[32vh] left-[15px] top-[calc(3.5rem+32vh)] hidden w-px bg-lp-ink/10 md:block" />
          {STEPS.map((s, i) => {
            const V = VIZ[i];
            const on = active === i;
            const done = active > i;
            return (
              <div key={s.kicker} className="relative flex flex-col justify-center py-10 md:min-h-[64vh] md:py-0 md:pl-14">
                <span
                  aria-hidden
                  className={`absolute left-0 top-1/2 hidden h-[31px] w-[31px] -translate-y-1/2 place-items-center rounded-full border transition-all duration-500 md:grid ${
                    on ? 'scale-110 border-transparent bg-lp-accent text-white shadow-[0_0_0_6px_rgba(76,141,255,0.18)]'
                      : done ? 'border-lp-accent/40 bg-lp-panel text-lp-accent' : 'border-lp-ink/15 bg-lp-panel text-lp-faint'
                  }`}
                >
                  <s.icon className="h-3.5 w-3.5" />
                </span>
                <motion.div animate={{ opacity: on ? 1 : 0.38 }} transition={{ duration: 0.4 }} className="max-md:!opacity-100">
                  <div className="font-mono text-[12px] uppercase tracking-[0.16em] text-lp-accent">{s.kicker}</div>
                  <h3 className="mt-3 text-[clamp(1.5rem,2.6vw,2.2rem)] font-semibold leading-tight tracking-[-0.02em] text-lp-fg">{s.title}</h3>
                  <p className="mt-4 max-w-[480px] text-[16px] leading-relaxed text-lp-muted">{s.body}</p>
                  <div className="lp-stage mt-6 overflow-hidden rounded-2xl border p-2.5 md:hidden">
                    <V result={result} preset={preset} reduce={reduce} />
                  </div>
                </motion.div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
