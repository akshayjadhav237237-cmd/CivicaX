/**
 * Cursor-reactive UI primitives for the landing page.
 * All of them degrade to static elements on touch devices and for prefers-reduced-motion.
 */
import { useEffect, useRef, useState, useCallback } from 'react';
import { motion, useMotionValue, useSpring, useTransform, useInView, animate, useReducedMotion, useScroll } from 'framer-motion';
import { useLanguageStore } from '../../stores/languageStore';
import { toHindi } from '../../i18n/domTranslate';
import Lenis from 'lenis';

export const finePointer = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches;

/** Inertial smooth scrolling for the landing page (Lenis). */
export function useLenis(enabled = true) {
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!enabled || reduce) return undefined;
    const lenis = new Lenis({ duration: 1.1, easing: (t) => 1 - Math.pow(1 - t, 4), smoothWheel: true });
    let raf;
    const loop = (time) => { lenis.raf(time); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    // In-page anchor links glide instead of jumping
    const onClick = (e) => {
      const a = e.target.closest?.('a[href^="#"]');
      if (!a) return;
      const el = document.querySelector(a.getAttribute('href'));
      if (el) { e.preventDefault(); lenis.scrollTo(el, { offset: -72 }); }
    };
    document.addEventListener('click', onClick);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('click', onClick); lenis.destroy(); };
  }, [enabled, reduce]);
}

/** Element drifts toward the cursor while hovered (magnetic button). */
export function Magnetic({ children, strength = 0.35, className = '', ...rest }) {
  const ref = useRef(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 220, damping: 16, mass: 0.4 });
  const sy = useSpring(y, { stiffness: 220, damping: 16, mass: 0.4 });
  const reduce = useReducedMotion();

  const onMove = (e) => {
    if (reduce || !finePointer()) return;
    const r = ref.current.getBoundingClientRect();
    x.set((e.clientX - (r.left + r.width / 2)) * strength);
    y.set((e.clientY - (r.top + r.height / 2)) * strength);
  };
  const reset = () => { x.set(0); y.set(0); };

  return (
    <motion.div ref={ref} onPointerMove={onMove} onPointerLeave={reset} style={{ x: sx, y: sy }} className={`inline-flex ${className}`} {...rest}>
      {children}
    </motion.div>
  );
}

/** Card with a radial light that follows the cursor and a border that lights up near it. */
export function SpotlightCard({ children, className = '', color = 'rgba(76,141,255,0.16)', tilt = false, ...rest }) {
  const ref = useRef(null);
  const mx = useMotionValue(-999);
  const my = useMotionValue(-999);
  const rx = useSpring(useMotionValue(0), { stiffness: 160, damping: 18 });
  const ry = useSpring(useMotionValue(0), { stiffness: 160, damping: 18 });
  const bg = useTransform([mx, my], ([x, y]) => `radial-gradient(420px circle at ${x}px ${y}px, ${color}, transparent 65%)`);
  const border = useTransform([mx, my], ([x, y]) => `radial-gradient(260px circle at ${x}px ${y}px, rgba(76,141,255,0.6), transparent 70%)`);
  const reduce = useReducedMotion();

  const onMove = (e) => {
    const r = ref.current.getBoundingClientRect();
    mx.set(e.clientX - r.left);
    my.set(e.clientY - r.top);
    if (tilt && !reduce && finePointer()) {
      rx.set(((e.clientY - r.top) / r.height - 0.5) * -7);
      ry.set(((e.clientX - r.left) / r.width - 0.5) * 7);
    }
  };
  const onLeave = () => { mx.set(-999); my.set(-999); rx.set(0); ry.set(0); };

  return (
    <motion.div
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 900 }}
      className={`lp-card group relative overflow-hidden rounded-[22px] border ${className}`}
      {...rest}
    >
      {/* lit border */}
      <motion.div aria-hidden className="pointer-events-none absolute inset-0 rounded-[22px] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: border, WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)', WebkitMaskComposite: 'xor', maskComposite: 'exclude', padding: 1 }} />
      {/* spotlight */}
      <motion.div aria-hidden className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ background: bg }} />
      <div className="relative h-full">{children}</div>
    </motion.div>
  );
}

/** Ring that trails the cursor, swells over interactive elements and shows contextual labels (desktop only). */
export function CursorFollower() {
  const [enabled] = useState(() => finePointer() && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const [hovering, setHovering] = useState(false);
  const [label, setLabel] = useState('');
  const [down, setDown] = useState(false);
  const x = useMotionValue(-100);
  const y = useMotionValue(-100);
  const sx = useSpring(x, { stiffness: 500, damping: 40, mass: 0.5 });
  const sy = useSpring(y, { stiffness: 500, damping: 40, mass: 0.5 });
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!enabled || reduce) return undefined;
    const move = (e) => {
      x.set(e.clientX);
      y.set(e.clientY);
      const interactive = !!e.target.closest?.('a, button, [role="button"], input, [data-cursor="hover"]');
      setHovering(interactive);
      const host = interactive ? null : e.target.closest?.('[data-cursor-label]');
      setLabel(host ? host.getAttribute('data-cursor-label') : '');
    };
    const dn = () => setDown(true);
    const up = () => setDown(false);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerdown', dn);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', dn);
      window.removeEventListener('pointerup', up);
    };
  }, [enabled, reduce, x, y]);

  if (!enabled || reduce) return null;
  const size = hovering ? 46 : label ? 34 : 22;
  return (
    <motion.div aria-hidden className="pointer-events-none fixed left-0 top-0 z-[100] mix-blend-difference" style={{ x: sx, y: sy }}>
      <motion.div
        animate={{ width: size, height: size, scale: down ? 0.8 : 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 400, damping: 28 }}
        className="-translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80"
        style={{ background: hovering ? 'rgba(255,255,255,0.9)' : 'transparent' }}
      />
      {label && (
        <motion.span
          key={label}
          initial={{ opacity: 0, x: 6 }} animate={{ opacity: 1, x: 0 }}
          className="absolute left-6 top-0 -translate-y-1/2 whitespace-nowrap font-mono text-[10.5px] uppercase tracking-[0.18em] text-white"
        >
          {label}
        </motion.span>
      )}
    </motion.div>
  );
}

/** Thin progress bar along the top of the viewport. */
export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 140, damping: 30, mass: 0.3 });
  return (
    <motion.div aria-hidden className="fixed inset-x-0 top-0 z-[60] h-[2px] origin-left bg-[linear-gradient(90deg,#3B7BFF,#22D3B4)]" style={{ scaleX }} />
  );
}

/** Word-by-word rise-in reveal for headlines (observed on the container, so clipped words still trigger). */
export function RevealText({ text, className = '', delay = 0, as: Tag = 'span', serifWords = [] }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: '0px 0px -8% 0px' });
  const reduce = useReducedMotion();
  // The page translator works per text node, so a headline split into words is translated here
  // as one sentence instead (and marked so the translator leaves it alone).
  const hindi = useLanguageStore((s) => s.language === 'hi');
  const shownText = (hindi && toHindi(text)) || text;
  const serif = hindi ? serifWords.map((w) => toHindi(w) || w) : serifWords;
  const words = shownText.split(' ');
  const shown = inView || reduce;
  return (
    <Tag ref={ref} className={className} data-no-translate>
      <span className="sr-only">{shownText}</span>
      {words.map((w, i) => (
        <span key={i}>{i > 0 ? ' ' : ''}<span aria-hidden className="inline-block overflow-hidden pb-[0.12em] align-bottom">
          <motion.span
            className={`inline-block ${serif.includes(w.replace(/[.,।]/g, '')) ? 'font-serif-accent' : ''}`}
            initial={reduce ? false : { y: '110%' }}
            animate={shown ? { y: '0%' } : { y: '110%' }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: delay + i * 0.06 }}
          >
            {w}
          </motion.span>
        </span></span>
      ))}
    </Tag>
  );
}

/** Fade/slide in on scroll. */
export function Reveal({ children, delay = 0, y = 24, className = '', ...rest }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-12% 0px' }}
      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1], delay }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

/** Number that counts up when scrolled into view. */
export function CountUp({ to, duration = 1.6, decimals = 0, prefix = '', suffix = '', className = '' }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: '-10% 0px' });
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (!inView) return undefined;
    const c = animate(0, to, { duration, ease: [0.16, 1, 0.3, 1], onUpdate: setVal });
    return () => c.stop();
  }, [inView, to, duration]);
  return <span ref={ref} className={className}>{prefix}{val.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}{suffix}</span>;
}

/** Track pointer position normalised to [-1, 1] over an element. */
export function usePointerParallax() {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const onPointerMove = useCallback((e) => {
    const r = e.currentTarget.getBoundingClientRect();
    x.set(((e.clientX - r.left) / r.width) * 2 - 1);
    y.set(((e.clientY - r.top) / r.height) * 2 - 1);
  }, [x, y]);
  return { x, y, onPointerMove };
}

export const LEVEL_STYLE = {
  green: { label: 'Normal', color: '#22C55E', bg: 'rgba(34,197,94,0.12)', ring: 'rgba(34,197,94,0.35)' },
  yellow: { label: 'Watch', color: '#EAB308', bg: 'rgba(234,179,8,0.12)', ring: 'rgba(234,179,8,0.35)' },
  orange: { label: 'High risk', color: '#F97316', bg: 'rgba(249,115,22,0.12)', ring: 'rgba(249,115,22,0.35)' },
  red: { label: 'Critical', color: '#EF4444', bg: 'rgba(239,68,68,0.14)', ring: 'rgba(239,68,68,0.4)' },
};
