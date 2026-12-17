import { useRef, useState } from 'react';
import { motion, AnimatePresence, useScroll, useMotionValueEvent, useSpring } from 'framer-motion';
import { Satellite, Sprout, Mountain, Waves, Siren } from 'lucide-react';
import { RevealText, Reveal } from './interactive';

const STEPS = [
  {
    icon: Satellite,
    kicker: '01 · Ingest',
    title: 'Five feeds, every ten minutes.',
    body: 'NASA GPM IMERG rainfall, SMAP soil moisture, the Open-Meteo forecast, SRTM terrain and OpenStreetMap waterways are pulled in parallel. Each input is graded observed, model, fallback or missing — and a missing reading lowers confidence instead of being quietly invented.',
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
    body: 'Manning’s equation sizes each reach’s bankfull capacity; a compound-channel stage is solved for the incoming peak. Overflow depth at each zone is the stage minus its height above the bed, and the flood wave is routed reach by reach to estimate arrival time downstream.',
  },
  {
    icon: Siren,
    kicker: '05 · Warn & dispatch',
    title: 'Street-level warnings, not just a number.',
    body: 'Scores cross 40 / 60 / 80 into Watch, High and Critical. Alerts fire only when a level changes, push to citizens in the affected streets, and come with sized resources — boats, ambulances, relief kits — for responders and the district command.',
  },
];

function VizIngest() {
  const rows = [
    ['NASA GPM IMERG', 'Rainfall rate', 'observed'],
    ['NASA SMAP L3', 'Soil moisture', 'observed'],
    ['Open-Meteo', '72 h forecast', 'model'],
    ['SRTM 30 m', 'Terrain slope', 'observed'],
    ['OpenStreetMap', 'Waterways · streets', 'observed'],
  ];
  return (
    <div className="space-y-2">
      {rows.map(([n, d, q], i) => (
        <motion.div key={n} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.07 }}
          className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5">
          <span className="relative flex h-2 w-2"><span className="absolute inset-0 animate-ping rounded-full bg-signal-400/60" style={{ animationDelay: `${i * 0.3}s` }} /><span className="relative h-2 w-2 rounded-full bg-signal-400" /></span>
          <span className="flex-1 text-[13.5px] text-white">{n}<span className="ml-2 text-slate-500">{d}</span></span>
          <span className="rounded-md bg-white/[0.05] px-2 py-0.5 font-mono text-[10.5px] uppercase text-slate-400">{q}</span>
        </motion.div>
      ))}
    </div>
  );
}

function VizCN() {
  // CN as a function of wetness for CN-II 74
  const cn2 = 74;
  const cn1 = (4.2 * cn2) / (10 - 0.058 * cn2);
  const cn3 = (23 * cn2) / (10 + 0.13 * cn2);
  const pts = Array.from({ length: 41 }, (_, i) => {
    const w = i / 40;
    const cn = w < 0.5 ? cn1 + (cn2 - cn1) * (w / 0.5) : cn2 + (cn3 - cn2) * ((w - 0.5) / 0.5);
    return [20 + w * 300, 190 - ((cn - 50) / 50) * 170];
  });
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  return (
    <svg viewBox="0 0 340 220" className="w-full">
      {[0, 1, 2, 3].map((i) => <line key={i} x1="20" x2="320" y1={20 + i * 56.7} y2={20 + i * 56.7} stroke="rgba(255,255,255,0.05)" />)}
      <motion.path d={d} fill="none" stroke="#2EE6C5" strokeWidth="2.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, ease: 'easeInOut' }} />
      {[[0, 'CN-I dry'], [0.5, 'CN-II'], [1, 'CN-III wet']].map(([w, l]) => {
        const p = pts[Math.round(w * 40)];
        return <g key={l}><circle cx={p[0]} cy={p[1]} r="4" fill="#04060c" stroke="#2EE6C5" strokeWidth="2" /><text x={p[0]} y={p[1] - 12} fill="#94A3B8" fontSize="11" textAnchor={w === 1 ? 'end' : w === 0 ? 'start' : 'middle'}>{l}</text></g>;
      })}
      <text x="20" y="214" fill="#64748B" fontSize="10.5">wetness →</text>
      <text x="320" y="214" fill="#64748B" fontSize="10.5" textAnchor="end">curve number ↑</text>
    </svg>
  );
}

function VizHydrograph() {
  return (
    <svg viewBox="0 0 340 220" className="w-full">
      <line x1="20" x2="320" y1="190" y2="190" stroke="rgba(255,255,255,0.12)" />
      {/* rain bars */}
      {[8, 14, 26, 40, 30, 18, 9, 4].map((h, i) => (
        <motion.rect key={i} x={30 + i * 14} width="9" y={20} rx="2" fill="#4C8DFF" initial={{ height: 0 }} animate={{ height: h }} transition={{ delay: i * 0.05 }} opacity="0.8" />
      ))}
      <motion.path d="M20 178 L 120 178 L 190 46 L 320 170" fill="rgba(76,141,255,0.10)" stroke="#7AAEFF" strokeWidth="2.5" strokeLinejoin="round"
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.3, delay: 0.3 }} />
      <line x1="190" x2="190" y1="46" y2="190" stroke="rgba(255,255,255,0.18)" strokeDasharray="3 4" />
      <text x="196" y="44" fill="#E2E8F0" fontSize="11">qp = 0.208·A·Q / Tp</text>
      <text x="190" y="205" fill="#64748B" fontSize="10.5" textAnchor="middle">Tp</text>
      <text x="320" y="205" fill="#64748B" fontSize="10.5" textAnchor="end">time →</text>
    </svg>
  );
}

function VizChannel() {
  return (
    <svg viewBox="0 0 340 220" className="w-full">
      <path d="M10 40 L 70 120 L 120 120 L 135 180 L 205 180 L 220 120 L 270 120 L 330 40" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="2" />
      <motion.path
        fill="rgba(76,141,255,0.35)" stroke="#7AAEFF" strokeWidth="1.5"
        initial={{ d: 'M130 160 L 210 160 L 205 180 L 135 180 Z' }}
        animate={{ d: ['M130 160 L 210 160 L 205 180 L 135 180 Z', 'M106 100 L 234 100 L 220 120 L 205 180 L 135 180 L 120 120 Z', 'M130 160 L 210 160 L 205 180 L 135 180 Z'] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
      />
      <line x1="60" x2="280" y1="120" y2="120" stroke="#EF4444" strokeDasharray="4 4" opacity="0.7" />
      <text x="282" y="116" fill="#F87171" fontSize="10.5">bankfull</text>
      <text x="170" y="210" fill="#64748B" fontSize="10.5" textAnchor="middle">Q = (1/n) · A · R^⅔ · S^½</text>
    </svg>
  );
}

function VizAlerts() {
  const items = [
    ['#EF4444', 'CRITICAL · Zone C · Rambara bridge', 'Overflow 0.43 m · evacuate low path'],
    ['#F97316', 'HIGH · Zone D · Gaurikund', 'Peak in 38 min · stage 2.9 m'],
    ['#EAB308', 'WATCH · Zone E · Sonprayag', 'Wave arrives in 61 min'],
  ];
  return (
    <div className="space-y-2.5">
      {items.map(([c, t, d], i) => (
        <motion.div key={t} initial={{ opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: i * 0.12 }}
          className="flex items-start gap-3 rounded-xl border bg-white/[0.02] p-3.5" style={{ borderColor: `${c}40` }}>
          <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: c, boxShadow: `0 0 12px ${c}` }} />
          <div>
            <div className="text-[13px] font-medium text-white">{t}</div>
            <div className="text-[12px] text-slate-400">{d}</div>
          </div>
        </motion.div>
      ))}
      <div className="pt-1 text-center font-mono text-[10.5px] text-slate-600">illustrative alert feed</div>
    </div>
  );
}

const VIZ = [VizIngest, VizCN, VizHydrograph, VizChannel, VizAlerts];

export function PipelineScroll() {
  const ref = useRef(null);
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 60%', 'end 60%'] });
  const bar = useSpring(scrollYProgress, { stiffness: 120, damping: 24 });
  useMotionValueEvent(scrollYProgress, 'change', (v) => setActive(Math.min(STEPS.length - 1, Math.max(0, Math.floor(v * STEPS.length)))));
  const Viz = VIZ[active];
  const Icon = STEPS[active].icon;

  return (
    <section id="how" className="relative border-y border-white/[0.06] bg-[#05070e]">
      <div className="mx-auto max-w-[1240px] px-5 pt-28 sm:px-8 md:pt-36">
        <Reveal><div className="eyebrow text-signal-400">How it works</div></Reveal>
        <h2 className="mt-4 max-w-[820px] text-[clamp(2rem,4.5vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.03em] text-white">
          <RevealText text="From a raindrop over Kedarnath to a warning on a street in Sonprayag." serifWords={['raindrop', 'warning']} />
        </h2>
      </div>

      <div ref={ref} className="mx-auto grid max-w-[1240px] gap-10 px-5 pb-28 sm:px-8 md:grid-cols-2 md:pb-36">
        <div className="hidden md:block">
          <div className="sticky top-28 mt-16">
            <div className="rounded-[26px] border border-white/[0.07] bg-[#070b16] p-7">
              <div className="mb-6 flex items-center justify-between">
                <span className="flex items-center gap-2.5 text-[13px] text-slate-300">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/[0.05]"><Icon className="h-4 w-4 text-azure-400" /></span>
                  {STEPS[active].kicker}
                </span>
                <span className="font-mono text-[11px] text-slate-600">{active + 1} / {STEPS.length}</span>
              </div>
              <div className="flex min-h-[260px] items-center">
                <AnimatePresence mode="wait">
                  <motion.div key={active} className="w-full" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.35 }}>
                    <Viz />
                  </motion.div>
                </AnimatePresence>
              </div>
              <div className="mt-6 h-[3px] overflow-hidden rounded-full bg-white/[0.05]">
                <motion.div className="h-full origin-left bg-gradient-to-r from-azure-500 to-signal-400" style={{ scaleX: bar }} />
              </div>
            </div>
          </div>
        </div>

        <div className="md:pt-16">
          {STEPS.map((s, i) => {
            const V = VIZ[i];
            return (
              <div key={s.kicker} className="flex min-h-[auto] flex-col justify-center py-10 md:min-h-[62vh] md:py-0">
                <motion.div animate={{ opacity: active === i ? 1 : 0.35 }} transition={{ duration: 0.4 }} className="max-md:!opacity-100">
                  <div className="font-mono text-[12px] uppercase tracking-[0.16em] text-azure-400">{s.kicker}</div>
                  <h3 className="mt-3 text-[clamp(1.5rem,2.6vw,2.2rem)] font-semibold leading-tight tracking-[-0.02em] text-white">{s.title}</h3>
                  <p className="mt-4 max-w-[480px] text-[16px] leading-relaxed text-slate-400">{s.body}</p>
                  <div className="mt-6 rounded-2xl border border-white/[0.07] bg-[#070b16] p-5 md:hidden"><V /></div>
                </motion.div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
