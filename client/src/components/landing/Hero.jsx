import { Component, Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { ArrowRight, CloudRain, Waves, Timer, Users, Activity, MapPin, Zap } from 'lucide-react';
import { Magnetic, RevealText, LEVEL_STYLE } from './interactive';
import { rainForIntensity, runScenario, maxLoad, waterForLoad } from './scenario';

const HeroValley = lazy(() => import('./HeroValley'));

const hasWebGL = () => {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGL2RenderingContext && c.getContext('webgl2'));
  } catch {
    return false;
  }
};

class SceneBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err) { console.warn('3D hero disabled:', err?.message); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

/** Lightweight fallback when WebGL2 is unavailable: layered ridgelines. */
function StaticValley({ dark }) {
  const ridge = (i) => `M0 ${260 + i * 34} C 120 ${180 + i * 30}, 220 ${230 + i * 36}, 330 ${200 + i * 34} S 520 ${150 + i * 28}, 640 ${210 + i * 32} S 760 ${170 + i * 30}, 800 ${200 + i * 34} L800 400 L0 400 Z`;
  const fills = dark
    ? ['#0E1526', '#0B1220', '#080E1A', '#060A14']
    : ['#CBD6E4', '#B3C2D6', '#94A8C1', '#7E93AF'];
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      <div className={`absolute inset-0 ${dark ? 'bg-[linear-gradient(180deg,#02040a,#0a1430)]' : 'bg-[linear-gradient(180deg,#5D8FD6,#DCE7F2)]'}`} />
      <svg className="absolute inset-x-0 bottom-0 h-[78%] w-full" viewBox="0 0 800 400" preserveAspectRatio="none">
        {fills.map((f, i) => <path key={i} d={ridge(i)} fill={f} />)}
        <path d="M330 400 C 360 330, 420 320, 400 260 S 430 210, 450 190" fill="none" stroke={dark ? '#2F6FEA' : '#5B9BD8'} strokeWidth="6" strokeLinecap="round" opacity="0.8" />
      </svg>
    </div>
  );
}

function Stat({ icon: Icon, label, value, unit, accent }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.14em] text-lp-faint">
        <Icon className="h-3 w-3" /> {label}
      </div>
      <div className="mt-1 font-mono text-[22px] leading-none tabular-nums text-lp-fg" style={accent ? { color: accent } : undefined}>
        {value}<span className="ml-1 text-[11px] text-lp-faint">{unit}</span>
      </div>
    </div>
  );
}

const VILLAGE_MARKERS = [
  { name: 'Kedarnath', codes: ['A', 'B'], alt: '3,583 m' },
  { name: 'Rambara', codes: ['C'], alt: '2,740 m' },
  { name: 'Gaurikund', codes: ['D'], alt: '1,982 m' },
  { name: 'Sonprayag', codes: ['E'], alt: '1,829 m' },
];
const RANK = { green: 0, yellow: 1, orange: 2, red: 3 };

/** HTML pins that HeroValley positions over their 3D villages every frame. */
function ZoneMarkers({ markerRefs, result, storm }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 hidden sm:block">
      {VILLAGE_MARKERS.map((m) => {
        const zones = result.zones.filter((z) => m.codes.includes(z.code));
        const worst = zones.reduce((a, z) => (RANK[z.level] > RANK[a.level] ? z : a), zones[0] || { level: 'green' });
        const s = LEVEL_STYLE[worst.level] || LEVEL_STYLE.green;
        const eta = zones.length ? Math.min(...zones.map((z) => z.waveEtaMin ?? Infinity)) : Infinity;
        const detail = worst.level === 'green'
          ? m.alt
          : Number.isFinite(eta) && eta > 0 ? `${s.label} · peak in ${eta} min` : s.label;
        return (
          <div
            key={m.name}
            ref={(el) => { markerRefs.current[m.name] = el; }}
            className="absolute left-0 top-0 opacity-0 transition-opacity duration-500 will-change-transform"
          >
            <div className="relative -translate-x-1/2 -translate-y-full pb-2">
              <div className="lp-glass flex items-center gap-2 whitespace-nowrap rounded-full border py-1 pl-1.5 pr-3 text-[11.5px]">
                <span className="relative grid h-4 w-4 place-items-center">
                  {worst.level !== 'green' && (
                    <span className="absolute inset-0 rounded-full" style={{ background: s.color, animation: 'lp-pulse-ring 1.6s ease-out infinite' }} />
                  )}
                  <span className="relative h-2 w-2 rounded-full" style={{ background: s.color, boxShadow: `0 0 10px ${s.color}` }} />
                </span>
                <span className="font-medium text-lp-fg">{m.name}</span>
                <span className="font-mono text-[10.5px] text-lp-muted" style={storm > 0.05 && worst.level !== 'green' ? { color: s.color } : undefined}>{detail}</span>
              </div>
              <div className="mx-auto h-2 w-px bg-lp-ink/40" />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Hero({ dark = true }) {
  const sectionRef = useRef(null);
  const reduce = useReducedMotion();
  const stateRef = useRef({ intensity: 0, water: 0.05, level: 'green', pointer: { x: 0.25, y: -0.1 }, pointerInside: false, reduce: false });
  const markerRefs = useRef({});
  const holding = useRef(false);
  const [webgl] = useState(hasWebGL);
  const [visible, setVisible] = useState(true);
  const [isHolding, setIsHolding] = useState(false);
  const [hud, setHud] = useState(() => ({ intensity: 0, result: runScenario({ rainMmHr: rainForIntensity(0) }) }));

  useEffect(() => { stateRef.current.reduce = !!reduce; }, [reduce]);

  // Pause rendering when the hero is scrolled away
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || !('IntersectionObserver' in window)) return undefined;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.02 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Storm intensity integrator: rises while held, drains when released; the engine re-runs ~7×/s
  useEffect(() => {
    let raf;
    let last = performance.now();
    let lastEngine = 0;
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = stateRef.current;
      s.intensity = holding.current ? Math.min(1, s.intensity + dt * 0.4) : Math.max(0, s.intensity - dt * 0.16);
      if (now - lastEngine > 140) {
        lastEngine = now;
        const result = runScenario({ rainMmHr: rainForIntensity(s.intensity) });
        s.water = waterForLoad(maxLoad(result));
        s.level = result.level;
        setHud((prev) => (Math.abs(prev.intensity - s.intensity) < 0.002 ? prev : { intensity: s.intensity, result }));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const stop = () => { holding.current = false; setIsHolding(false); };
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('blur', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('blur', stop);
    };
  }, []);

  const onPointerMove = (e) => {
    const r = sectionRef.current.getBoundingClientRect();
    const s = stateRef.current;
    s.pointer = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -(((e.clientY - r.top) / r.height) * 2 - 1) };
    s.pointerInside = true;
  };
  const start = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest?.('a, button:not([data-storm]), input')) return;
    onPointerMove(e);
    holding.current = true;
    setIsHolding(true);
  };
  const onKey = (down) => (e) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    holding.current = down;
    setIsHolding(down);
  };

  const r = hud.result;
  const lvl = LEVEL_STYLE[r.level] || LEVEL_STYLE.green;
  const load = maxLoad(r);
  const sonprayag = useMemo(() => r.zones.find((z) => z.code === 'E'), [r]);
  const rain = rainForIntensity(hud.intensity);
  const exposed = r.populationAtRisk || 0;
  const draining = !isHolding && hud.intensity > 0.02;
  const storm = hud.intensity;

  let stormTitle = 'Press & hold to summon the monsoon';
  let stormSub = 'Snow on the peaks, rain in the valley — the engine routes it to every village';
  if (isHolding) {
    stormTitle = storm > 0.72 ? 'Cloudburst — lightning over the valley' : 'Storm building…';
    stormSub = `${rain.toFixed(0)} mm/h of rain · move the cursor to steer the storm cell`;
  } else if (draining) {
    stormTitle = 'Releasing — the river drains';
    stormSub = 'Let go and the engine recomputes as the storm passes';
  }

  return (
    <section
      ref={sectionRef}
      onPointerDown={start}
      onPointerMove={onPointerMove}
      data-cursor-label={isHolding ? 'Raining' : 'Hold for rain'}
      className="relative isolate flex min-h-[100svh] select-none flex-col overflow-hidden bg-lp-bg"
      style={{ touchAction: 'pan-y' }}
    >
      {/* 3D valley */}
      <div className="absolute inset-0 -z-10">
        {webgl ? (
          <SceneBoundary fallback={<StaticValley dark={dark} />}>
            <Suspense fallback={<StaticValley dark={dark} />}>
              <HeroValley stateRef={stateRef} markerRefs={markerRefs} active={visible} dark={dark} />
            </Suspense>
          </SceneBoundary>
        ) : <StaticValley dark={dark} />}
        {webgl && <ZoneMarkers markerRefs={markerRefs} result={r} storm={storm} />}
        <div className="lp-hero-top pointer-events-none absolute inset-0" />
        <div className="lp-hero-side pointer-events-none absolute inset-0" />
      </div>

      <div className="pointer-events-none mx-auto flex w-full max-w-[1240px] flex-1 flex-col px-5 pb-8 pt-32 sm:px-8 md:pt-40">
        <div className="pointer-events-auto max-w-[760px]">
          <motion.div
            initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.7 }}
            className="lp-glass inline-flex max-w-full items-center gap-2 rounded-full border py-1.5 pl-2 pr-4 text-[12.5px] text-lp-text"
          >
            <span className="grid h-5 w-5 place-items-center rounded-full bg-lp-accent/15 text-lp-accent"><MapPin className="h-3 w-3" /></span>
            <span className="truncate">Flood early warning for the Kedarnath–Mandakini valley, Uttarakhand</span>
          </motion.div>
          <h1 className="mt-7 text-[clamp(2.6rem,7vw,5.6rem)] font-semibold leading-[0.98] tracking-[-0.035em] text-lp-fg">
            <RevealText text="Know the river" className="block" />
            <RevealText text="before it rises." className="block" delay={0.18} serifWords={['rises']} />
          </h1>
          <motion.p
            initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55, duration: 0.8 }}
            className="mt-6 max-w-[560px] text-[17px] leading-relaxed text-lp-muted"
          >
            CivicaX turns satellite rainfall, soil moisture and terrain into street-level flood warnings —
            minutes to hours before the water arrives, with a recommended response for every zone.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7, duration: 0.8 }}
            className="mt-9 flex flex-wrap items-center gap-3"
          >
            <Magnetic>
              <Link to="/register" className="group inline-flex h-12 items-center gap-2 rounded-full bg-lp-fg px-6 text-[15px] font-medium text-lp-bg transition-colors hover:bg-lp-cta-hover">
                Get early warnings
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </Magnetic>
            <Magnetic strength={0.25}>
              <a href="#engine" className="lp-glass inline-flex h-12 items-center gap-2 rounded-full border px-6 text-[15px] text-lp-fg transition-colors hover:bg-lp-ink/[0.08]">
                Run the flood engine
              </a>
            </Magnetic>
          </motion.div>
        </div>

        {/* Storm control + engine HUD */}
        <div className="mt-auto flex flex-col gap-4 pt-16 lg:flex-row lg:items-end lg:justify-between">
          <button
            type="button"
            data-storm
            onKeyDown={onKey(true)}
            onKeyUp={onKey(false)}
            onPointerDown={start}
            className={`lp-glass pointer-events-auto group relative flex max-w-[440px] items-center gap-3.5 self-start overflow-hidden rounded-2xl border py-2.5 pl-2.5 pr-5 text-left transition-shadow ${isHolding ? 'shadow-[0_0_0_4px_rgba(76,141,255,0.25)]' : ''}`}
            aria-label="Press and hold to intensify the storm"
          >
            {/* rain streaks inside the button while held */}
            {isHolding && !reduce && (
              <span aria-hidden className="pointer-events-none absolute inset-0">
                {Array.from({ length: 14 }).map((_, i) => (
                  <span key={i} className="absolute top-0 h-3 w-px bg-azure-400/70"
                    style={{ left: `${(i * 37) % 100}%`, animation: `lp-drop ${0.5 + (i % 4) * 0.12}s linear ${(i % 5) * 0.09}s infinite` }} />
                ))}
              </span>
            )}
            <span className="relative grid h-11 w-11 shrink-0 place-items-center">
              <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90">
                <circle cx="22" cy="22" r="19" fill="none" className="stroke-lp-ink/15" strokeWidth="2.5" />
                <circle cx="22" cy="22" r="19" fill="none" stroke={lvl.color} strokeWidth="2.5" strokeLinecap="round"
                  strokeDasharray={119.4} strokeDashoffset={119.4 * (1 - storm)} />
              </svg>
              <motion.span animate={isHolding && !reduce ? { y: [0, -1.5, 0] } : { y: 0 }} transition={{ repeat: Infinity, duration: 0.6 }}>
                {storm > 0.72 ? <Zap className="h-5 w-5 text-amber-400" /> : <CloudRain className={`h-5 w-5 ${isHolding ? 'text-azure-400' : 'text-lp-muted'}`} />}
              </motion.span>
            </span>
            <span className="relative min-w-0">
              <span className="block text-[14px] font-medium text-lp-fg">{stormTitle}</span>
              <span className="mt-0.5 block text-[12px] leading-snug text-lp-faint">{stormSub}</span>
            </span>
          </button>

          <motion.div
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9, duration: 0.8 }}
            className="lp-glass pointer-events-auto w-full rounded-2xl border p-4 lg:w-[540px]"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-lp-faint">What-if · Mandakini basin · live engine</span>
              <AnimatePresence mode="wait">
                <motion.span
                  key={r.level}
                  initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
                  className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider"
                  style={{ color: lvl.color, background: lvl.bg, boxShadow: `inset 0 0 0 1px ${lvl.ring}` }}
                >
                  {lvl.label} · {Math.round(r.score)}
                </motion.span>
              </AnimatePresence>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat icon={CloudRain} label="Rain" value={rain.toFixed(1)} unit="mm/h" />
              <Stat icon={Waves} label="River load" value={Math.round(load * 100)} unit="%" accent={load >= 1 ? LEVEL_STYLE.red.color : undefined} />
              <Stat icon={Timer} label="Peak → Sonprayag" value={sonprayag ? sonprayag.waveEtaMin : '—'} unit="min" />
              <Stat icon={Users} label="Exposed" value={exposed.toLocaleString('en-IN')} unit="ppl" />
            </div>
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-lp-ink/[0.07]">
              <motion.div className="h-full rounded-full" animate={{ width: `${Math.min(100, load * 50)}%`, backgroundColor: lvl.color }} transition={{ type: 'spring', stiffness: 120, damping: 20 }} />
            </div>
            <div className="mt-1.5 flex justify-between font-mono text-[10px] text-lp-faint">
              <span>0</span><span className="flex items-center gap-1"><Activity className="h-2.5 w-2.5" />bankfull</span><span>2× capacity</span>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
