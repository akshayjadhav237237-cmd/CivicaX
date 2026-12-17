import { Component, Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { ArrowRight, CloudRain, Waves, Timer, Users, Activity } from 'lucide-react';
import { Magnetic, RevealText, LEVEL_STYLE } from './interactive';
import { rainForIntensity, runScenario, maxLoad, waterForLoad } from './scenario';
import { useLiveRisk, timeAgo } from './useLiveRisk';

const HeroValley = lazy(() => import('./HeroValley'));

const hasWebGL = () => {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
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

function StaticValley() {
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(120%_80%_at_50%_100%,rgba(46,107,255,0.22),transparent_60%)]" />
      <svg className="absolute inset-x-0 bottom-0 h-[70%] w-full opacity-40" viewBox="0 0 800 400" preserveAspectRatio="none">
        {Array.from({ length: 14 }).map((_, i) => (
          <path key={i} d={`M0 ${400 - i * 22} C 200 ${330 - i * 20}, 300 ${390 - i * 26}, 400 ${360 - i * 24} S 650 ${300 - i * 18}, 800 ${380 - i * 24}`}
            fill="none" stroke="rgba(122,174,255,0.35)" strokeWidth="1" />
        ))}
      </svg>
    </div>
  );
}

function LiveChip() {
  const { data, status } = useLiveRisk();
  let dot = '#64748B';
  let text = 'Connecting to the live basin feed…';
  if (status === 'offline') {
    text = 'Live feed unreachable — the simulator below still runs locally';
  } else if (data) {
    const s = LEVEL_STYLE[data.level] || LEVEL_STYLE.green;
    dot = data.status === 'insufficient_data' ? '#94A3B8' : s.color;
    text = data.status === 'insufficient_data'
      ? `Mandakini basin · limited sensor data · ${timeAgo(data.computedAt)}`
      : `Mandakini basin · ${s.label} · score ${Math.round(data.score)} · ${timeAgo(data.computedAt)}`;
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.7 }}
      className="inline-flex max-w-full items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.04] py-1.5 pl-2 pr-4 text-[12.5px] text-slate-300 backdrop-blur-md"
    >
      <span className="relative flex h-2 w-2 shrink-0">
        <span className="absolute inset-0 animate-ping rounded-full opacity-60" style={{ background: dot }} />
        <span className="relative h-2 w-2 rounded-full" style={{ background: dot }} />
      </span>
      <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-slate-500">Live</span>
      <span className="truncate">{text}</span>
    </motion.div>
  );
}

function Stat({ icon: Icon, label, value, unit, accent }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.14em] text-slate-500">
        <Icon className="h-3 w-3" /> {label}
      </div>
      <div className="mt-1 font-mono text-[22px] leading-none tabular-nums text-white" style={accent ? { color: accent } : undefined}>
        {value}<span className="ml-1 text-[11px] text-slate-500">{unit}</span>
      </div>
    </div>
  );
}

export function Hero() {
  const sectionRef = useRef(null);
  const stateRef = useRef({ intensity: 0, water: 0.05, level: 'green', cursorActive: false });
  const holding = useRef(false);
  const [webgl] = useState(hasWebGL);
  const [visible, setVisible] = useState(true);
  const [isHolding, setIsHolding] = useState(false);
  const [hud, setHud] = useState(() => ({ intensity: 0, result: runScenario({ rainMmHr: rainForIntensity(0) }) }));
  const reduce = useReducedMotion();

  // Pause rendering when the hero is scrolled away
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || !('IntersectionObserver' in window)) return undefined;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.02 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Storm intensity integrator: rises while held, drains when released
  useEffect(() => {
    let raf;
    let last = performance.now();
    let lastEngine = 0;
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = stateRef.current;
      s.intensity = holding.current ? Math.min(1, s.intensity + dt * 0.32) : Math.max(0, s.intensity - dt * 0.18);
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

  const start = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest?.('a, button:not([data-storm]), input')) return;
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

  return (
    <section
      ref={sectionRef}
      onPointerDown={start}
      className="relative isolate flex min-h-[100svh] select-none flex-col overflow-hidden bg-[#04060c]"
      style={{ touchAction: 'pan-y' }}
    >
      {/* 3D valley */}
      <div className="absolute inset-0 -z-10">
        {webgl && !reduce ? (
          <SceneBoundary fallback={<StaticValley />}>
            <Suspense fallback={<StaticValley />}>
              <HeroValley stateRef={stateRef} active={visible} />
            </Suspense>
          </SceneBoundary>
        ) : <StaticValley />}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(4,6,12,0.88)_0%,rgba(4,6,12,0.25)_38%,rgba(4,6,12,0)_60%,rgba(4,6,12,0.85)_100%)]" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_60%_at_15%_35%,rgba(4,6,12,0.75),transparent_70%)]" />
      </div>

      <div className="pointer-events-none mx-auto flex w-full max-w-[1240px] flex-1 flex-col px-5 pb-8 pt-32 sm:px-8 md:pt-40">
        <div className="pointer-events-auto max-w-[760px]">
          <LiveChip />
          <h1 className="mt-7 text-[clamp(2.6rem,7vw,5.6rem)] font-semibold leading-[0.98] tracking-[-0.035em] text-white">
            <RevealText text="Know the river" className="block" />
            <RevealText text="before it rises." className="block" delay={0.18} serifWords={['rises']} />
          </h1>
          <motion.p
            initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55, duration: 0.8 }}
            className="mt-6 max-w-[560px] text-[17px] leading-relaxed text-slate-400"
          >
            CivicaX turns satellite rainfall, soil moisture and terrain into street-level flood warnings for the
            Kedarnath–Mandakini valley — minutes to hours before the water arrives, with a recommended response for every zone.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7, duration: 0.8 }}
            className="mt-9 flex flex-wrap items-center gap-3"
          >
            <Magnetic>
              <Link to="/register" className="group inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 text-[15px] font-medium text-[#04060c] transition-colors hover:bg-azure-300">
                Get early warnings
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </Magnetic>
            <Magnetic strength={0.25}>
              <a href="#engine" className="inline-flex h-12 items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-6 text-[15px] text-white backdrop-blur-md transition-colors hover:bg-white/[0.08]">
                Run the flood engine
              </a>
            </Magnetic>
          </motion.div>
        </div>

        {/* Storm HUD */}
        <div className="mt-auto flex flex-col gap-4 pt-16 lg:flex-row lg:items-end lg:justify-between">
          <button
            type="button"
            data-storm
            onKeyDown={onKey(true)}
            onKeyUp={onKey(false)}
            onPointerDown={start}
            className="pointer-events-auto group flex items-center gap-3 self-start rounded-full border border-white/10 bg-black/30 py-2 pl-2 pr-5 text-left text-[13px] text-slate-300 backdrop-blur-md"
            aria-label="Press and hold to intensify the storm"
          >
            <span className="relative grid h-9 w-9 place-items-center">
              <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
                <circle cx="18" cy="18" r="16" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="2" />
                <circle cx="18" cy="18" r="16" fill="none" stroke={lvl.color} strokeWidth="2" strokeLinecap="round"
                  strokeDasharray={100.5} strokeDashoffset={100.5 * (1 - hud.intensity)} />
              </svg>
              <CloudRain className={`h-4 w-4 ${isHolding ? 'text-white' : 'text-slate-400'}`} />
            </span>
            <span>
              <span className="block font-medium text-white">{isHolding ? 'Storm building…' : 'Press & hold anywhere'}</span>
              <span className="block text-[11.5px] text-slate-500">Rain falls under your cursor; the engine routes it down the valley</span>
            </span>
          </button>

          <motion.div
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9, duration: 0.8 }}
            className="pointer-events-auto w-full rounded-2xl border border-white/10 bg-[#070b16]/70 p-4 backdrop-blur-xl lg:w-[520px]"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-slate-500">What-if · Mandakini basin</span>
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
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
              <motion.div className="h-full rounded-full" animate={{ width: `${Math.min(100, load * 50)}%`, backgroundColor: lvl.color }} transition={{ type: 'spring', stiffness: 120, damping: 20 }} />
            </div>
            <div className="mt-1.5 flex justify-between font-mono text-[10px] text-slate-600">
              <span>0</span><span className="flex items-center gap-1"><Activity className="h-2.5 w-2.5" />bankfull</span><span>2× capacity</span>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
