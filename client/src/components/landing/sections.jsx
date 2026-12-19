import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  Siren, Landmark, Wrench, ShieldCheck, MapPinned, Radio, BellRing, Route, Users, Building2, HardHat, UserRound,
  ArrowRight, Loader2, Github,
} from 'lucide-react';
import { CountUp, Magnetic, Reveal, RevealText, SpotlightCard } from './interactive';
import { Logo } from './LandingNav';
import { useAuthStore, DEMO_ACCOUNTS, DEMO_PASSWORD } from '../../stores/authStore';

/* ───────────────────────────── Data sources marquee ───────────────────────────── */

const SOURCES = ['NASA GPM IMERG', 'NASA SMAP', 'Open-Meteo', 'SRTM 30 m DEM', 'OpenStreetMap', 'Overpass API', 'NDMA guidelines', 'SCS-CN · USDA TR-55', 'Manning hydraulics', 'Socket.io live push'];

export function SourcesMarquee() {
  const row = [...SOURCES, ...SOURCES];
  return (
    <section aria-label="Data sources and methods" className="relative overflow-hidden border-y border-lp-ink/[0.06] bg-lp-bg py-6">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-24 bg-gradient-to-r from-lp-bg to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-24 bg-gradient-to-l from-lp-bg to-transparent" />
      <div className="flex w-max animate-[marquee_38s_linear_infinite] gap-12 hover:[animation-play-state:paused]">
        {row.map((s, i) => (
          <span key={i} className="flex items-center gap-12 whitespace-nowrap font-mono text-[12.5px] uppercase tracking-[0.18em] text-lp-faint">
            {s}<span className="h-1 w-1 rounded-full bg-lp-ink/20" />
          </span>
        ))}
      </div>
    </section>
  );
}

/* ───────────────────────────── 2013 story ───────────────────────────── */

export function Story() {
  return (
    <section className="relative mx-auto max-w-[1240px] px-5 py-28 sm:px-8 md:py-36">
      <div className="grid gap-14 lg:grid-cols-[1.1fr_1fr] lg:items-end">
        <div>
          <Reveal><div className="eyebrow text-risk-orange">Why this exists</div></Reveal>
          <h2 className="mt-4 text-[clamp(2rem,4.5vw,3.5rem)] font-semibold leading-[1.04] tracking-[-0.03em] text-lp-fg">
            <RevealText text="In June 2013 the Mandakini rose faster than any warning could travel." serifWords={['faster']} />
          </h2>
          <Reveal delay={0.1}>
            <p className="mt-6 max-w-[560px] text-[16.5px] leading-relaxed text-lp-muted">
              A cloudburst and the collapse of the Chorabari lake sent a wall of water through Kedarnath, Rambara, Gaurikund and Sonprayag.
              The rain was visible from orbit hours earlier. What was missing was a system that turned that signal into
              a decision for every street, every responder and every pilgrim on the trail.
            </p>
          </Reveal>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {[
            [<CountUp key="a" to={5700} prefix="> " />, 'people officially reported dead or missing'],
            [<CountUp key="b" to={300} suffix=" mm" />, 'of rain over about two days in the upper valley'],
            [<CountUp key="c" to={110000} prefix="~" />, 'pilgrims and residents evacuated'],
            [<CountUp key="d" to={10} suffix=" min" />, 'CivicaX pipeline refresh interval'],
          ].map(([v, l], i) => (
            <Reveal key={i} delay={i * 0.08}>
              <SpotlightCard className="h-full p-5" color="rgba(249,115,22,0.10)">
                <div className="font-mono text-[clamp(1.6rem,3vw,2.3rem)] leading-none tabular-nums text-lp-fg">{v}</div>
                <div className="mt-3 text-[13px] leading-snug text-lp-muted">{l}</div>
              </SpotlightCard>
            </Reveal>
          ))}
          <p className="col-span-2 mt-1 text-[11px] text-lp-faint">Figures for 2013 from Government of Uttarakhand and NDMA reports; rainfall approximate.</p>
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────────── Four pillars (bento) ───────────────────────────── */

const PILLARS = [
  {
    icon: Siren, color: 'rgba(239,68,68,0.12)', accent: '#F87171', title: 'Emergency response & hydrology',
    body: 'A map with live flood depth on each street, SOS beacons from people in danger, road closures that keep rescue vehicles off submerged routes, and evacuation routing to high ground.',
    tags: ['Flood map', 'SOS', 'Road closures', 'Evacuation'], span: 'lg:col-span-7',
  },
  {
    icon: Landmark, color: 'rgba(76,141,255,0.14)', accent: '#7AAEFF', title: 'Government command center',
    body: 'Situation briefings written from the engine output, relief-camp capacity, missing-persons registry and district-level resource planning.',
    tags: ['AI briefings', 'Relief camps', 'Missing persons'], span: 'lg:col-span-5',
  },
  {
    icon: Wrench, color: 'rgba(46,230,197,0.12)', accent: '#4DEBD0', title: 'Civic grievance & infrastructure',
    body: 'Geo-tagged reports for potholes, blocked drains and broken lights, routed to the right department with a tracked SLA from submitted to resolved.',
    tags: ['Geo-tagged reports', 'Department routing', 'SLA'], span: 'lg:col-span-5',
  },
  {
    icon: ShieldCheck, color: 'rgba(234,179,8,0.12)', accent: '#FACC15', title: 'Citizen life safety',
    body: 'Push alerts for the street you are on, the nearest safe shelter, community-verified incident reports and a quick SOS — usable on a weak mountain connection.',
    tags: ['Push alerts', 'Safe routes', 'Community watch'], span: 'lg:col-span-7',
  },
];

export function Pillars() {
  return (
    <section id="platform" className="relative mx-auto max-w-[1240px] px-5 py-28 sm:px-8 md:py-36">
      <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div className="max-w-[680px]">
          <Reveal><div className="eyebrow text-azure-400">One platform, four pillars</div></Reveal>
          <h2 className="mt-4 text-[clamp(2rem,4.5vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.03em] text-lp-fg">
            <RevealText text="Built for the whole chain of response." serifWords={['whole']} />
          </h2>
        </div>
        <Reveal delay={0.1}><p className="max-w-[360px] text-[15px] leading-relaxed text-lp-muted">Every pillar reads the same live risk picture, so a citizen alert, a responder dispatch and a collector’s briefing never disagree.</p></Reveal>
      </div>

      <div className="mt-14 grid gap-4 lg:grid-cols-12">
        {PILLARS.map((p, i) => (
          <Reveal key={p.title} delay={i * 0.06} className={p.span}>
            <SpotlightCard tilt color={p.color} className="h-full p-7 sm:p-8">
              <div className="flex h-full flex-col">
                <div className="grid h-11 w-11 place-items-center rounded-xl border border-lp-ink/[0.08] bg-lp-ink/[0.03]">
                  <p.icon className="h-5 w-5" style={{ color: p.accent }} />
                </div>
                <h3 className="mt-6 text-[22px] font-semibold tracking-[-0.015em] text-lp-fg">{p.title}</h3>
                <p className="mt-3 max-w-[520px] text-[15px] leading-relaxed text-lp-muted">{p.body}</p>
                <div className="mt-auto flex flex-wrap gap-2 pt-7">
                  {p.tags.map((t) => <span key={t} className="rounded-full border border-lp-ink/[0.08] px-3 py-1 text-[12px] text-lp-muted">{t}</span>)}
                </div>
              </div>
            </SpotlightCard>
          </Reveal>
        ))}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          [MapPinned, 'Micro-zones A–E', 'Kedarnath to Sonprayag, each with its own channel geometry.'],
          [Radio, 'Live over WebSockets', 'Risk updates reach open dashboards the moment a level changes.'],
          [BellRing, 'Alerts on change only', 'No alert fatigue — a level must actually move to notify.'],
          [Route, 'Honest when blind', 'If a satellite feed drops, confidence falls and the UI says so.'],
        ].map(([Icon, t, d], i) => (
          <Reveal key={t} delay={0.1 + i * 0.05}>
            <SpotlightCard className="h-full p-5">
              <Icon className="h-[18px] w-[18px] text-lp-text" />
              <div className="mt-4 text-[15px] font-medium text-lp-fg">{t}</div>
              <div className="mt-1.5 text-[13.5px] leading-relaxed text-lp-faint">{d}</div>
            </SpotlightCard>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ───────────────────────────── Roles ───────────────────────────── */

const ROLE_INFO = {
  citizen: { icon: UserRound, sees: ['Alerts for the street you are on', 'Nearest safe shelter & route', 'One-tap SOS with GPS', 'Report damage and civic issues'] },
  responder: { icon: HardHat, sees: ['Live SOS queue by severity', 'Zone depth and flood-wave ETA', 'Road closures and safe access', 'Mark rescues resolved'] },
  department_op: { icon: Wrench, sees: ['Grievances routed to your department', 'SLA timers and assignment', 'Road and infrastructure status', 'Damage assessments'] },
  government: { icon: Building2, sees: ['District-wide risk & briefing', 'Population at risk by zone', 'Resource sizing for dispatch', 'Relief camps & missing persons'] },
  admin: { icon: Users, sees: ['Users and roles', 'Pipeline and data-source health', 'Alert history and audit', 'Everything other roles see'] },
};

export function Roles() {
  const [sel, setSel] = useState(DEMO_ACCOUNTS[0]);
  const [busy, setBusy] = useState(null);
  const login = useAuthStore((s) => s.login);
  const navigate = useNavigate();
  const info = ROLE_INFO[sel.role];

  const tryRole = async (acc) => {
    setBusy(acc.role);
    const res = await login(acc.email, DEMO_PASSWORD);
    setBusy(null);
    if (res.success) {
      toast.success(`Signed in as ${acc.name}${res.offline ? ' (offline demo)' : ''}`);
      navigate('/dashboard');
    } else {
      toast.error(res.error || 'Demo sign-in failed');
    }
  };

  return (
    <section id="roles" className="relative border-t border-lp-ink/[0.06] bg-lp-bg2">
      <div className="mx-auto max-w-[1240px] px-5 py-28 sm:px-8 md:py-36">
        <Reveal><div className="eyebrow text-signal-400">Try it as anyone</div></Reveal>
        <h2 className="mt-4 max-w-[760px] text-[clamp(2rem,4.5vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.03em] text-lp-fg">
          <RevealText text="Five roles. One live picture." serifWords={['live']} />
        </h2>

        <div className="mt-12 grid gap-4 lg:grid-cols-[340px_1fr]">
          <div className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible" role="tablist" aria-label="Roles">
            {DEMO_ACCOUNTS.map((a) => {
              const I = ROLE_INFO[a.role].icon;
              const on = a.role === sel.role;
              return (
                <button
                  key={a.role} type="button" role="tab" aria-selected={on}
                  onClick={() => setSel(a)} onMouseEnter={() => setSel(a)}
                  className={`relative flex shrink-0 items-center gap-3 rounded-2xl px-4 py-3.5 text-left transition-colors ${on ? 'text-lp-fg' : 'text-lp-muted hover:text-lp-fg'}`}
                >
                  {on && <motion.span layoutId="role-pill" className="absolute inset-0 rounded-2xl border border-lp-ink/10 bg-lp-ink/[0.05]" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
                  <I className="relative h-4 w-4" />
                  <span className="relative">
                    <span className="block text-[15px] font-medium">{a.label}</span>
                    <span className="hidden text-[12px] text-lp-faint lg:block">{a.name}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <SpotlightCard className="p-7 sm:p-9">
            <AnimatePresence mode="wait">
              <motion.div key={sel.role} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25 }}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="text-[13px] text-lp-faint">Demo account</div>
                    <div className="mt-1 text-[24px] font-semibold tracking-tight text-lp-fg">{sel.name}</div>
                    <div className="text-[14px] text-lp-muted">{sel.label} · {sel.city}</div>
                  </div>
                  <Magnetic strength={0.25}>
                    <button
                      type="button" onClick={() => tryRole(sel)} disabled={!!busy}
                      className="inline-flex h-11 items-center gap-2 rounded-full bg-lp-fg px-5 text-[14px] font-medium text-lp-bg transition-colors hover:bg-lp-cta-hover disabled:opacity-70"
                    >
                      {busy === sel.role ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      Try as {sel.label.toLowerCase()} <ArrowRight className="h-4 w-4" />
                    </button>
                  </Magnetic>
                </div>
                <ul className="mt-8 grid gap-3 sm:grid-cols-2">
                  {info.sees.map((s, i) => (
                    <motion.li key={s} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 * i }}
                      className="flex items-center gap-3 rounded-xl border border-lp-ink/[0.06] bg-lp-ink/[0.02] px-4 py-3 text-[14px] text-lp-text">
                      <span className="h-1.5 w-1.5 rounded-full bg-azure-400" />{s}
                    </motion.li>
                  ))}
                </ul>
                <p className="mt-6 font-mono text-[11.5px] text-lp-faint">Demo login · {sel.email} · password {DEMO_PASSWORD}</p>
              </motion.div>
            </AnimatePresence>
          </SpotlightCard>
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────────── CTA + footer ───────────────────────────── */

export function FinalCTA() {
  return (
    <section className="relative overflow-hidden">
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_100%,rgba(47,111,234,0.28),transparent_70%)]" />
      <div aria-hidden className="grid-bg absolute inset-0 opacity-40 [mask-image:radial-gradient(60%_70%_at_50%_80%,#000,transparent)]" />
      <div className="relative mx-auto max-w-[900px] px-5 py-32 text-center sm:px-8 md:py-44">
        <h2 className="text-[clamp(2.2rem,6vw,4.6rem)] font-semibold leading-[1] tracking-[-0.035em] text-lp-fg">
          <RevealText text="The next storm is already on the forecast." className="block" serifWords={['forecast.']} />
        </h2>
        <Reveal delay={0.15}>
          <p className="mx-auto mt-6 max-w-[520px] text-[16.5px] leading-relaxed text-lp-muted">Create a free account to get street-level alerts for the valley, or sign in to your department’s command view.</p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <Magnetic>
              <Link to="/register" className="group inline-flex h-12 items-center gap-2 rounded-full bg-lp-fg px-7 text-[15px] font-medium text-lp-bg transition-colors hover:bg-lp-cta-hover">
                Create free account <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </Magnetic>
            <Magnetic strength={0.25}>
              <Link to="/login" className="inline-flex h-12 items-center rounded-full border border-lp-ink/15 bg-lp-ink/[0.04] px-7 text-[15px] text-lp-fg backdrop-blur-md transition-colors hover:bg-lp-ink/[0.08]">
                Sign in
              </Link>
            </Magnetic>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function LandingFooter() {
  const onHome = useLocation().pathname === '/';
  return (
    <footer className="border-t border-lp-ink/[0.06] bg-lp-bg">
      <div className="mx-auto grid max-w-[1240px] gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-[300px] text-[13.5px] leading-relaxed text-lp-faint">Street-level flood warnings and civic help for the Kedarnath–Mandakini valley, Uttarakhand.</p>
        </div>
        {[
          ['Product', [['#engine', 'Flood engine'], ['#how', 'How it works'], ['#platform', 'Platform'], ['#roles', 'Roles']]],
          ['About', [['/about', 'About CivicaX'], ['/how-it-works', 'How the forecast works'], ['/privacy', 'Privacy'], ['/login', 'Sign in']]],
          ['Emergency', [['tel:112', 'National emergency · 112'], ['tel:1070', 'State EOC · 1070'], ['tel:1077', 'District control · 1077']]],
        ].map(([h, links]) => (
          <div key={h}>
            <div className="text-[12px] font-medium uppercase tracking-[0.14em] text-lp-faint">{h}</div>
            <ul className="mt-4 space-y-2.5">
              {links.map(([href, l]) => (
                <li key={l}>
                  {href.startsWith('/') || (href.startsWith('#') && !onHome) ? <Link to={href.startsWith('#') ? `/${href}` : href} className="text-[14px] text-lp-muted hover:text-lp-fg">{l}</Link>
                    : <a href={href} className="text-[14px] text-lp-muted hover:text-lp-fg">{l}</a>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mx-auto flex max-w-[1240px] flex-col justify-between gap-3 border-t border-lp-ink/[0.06] px-5 py-6 text-[12.5px] text-lp-faint sm:flex-row sm:px-8">
        <span>© {new Date().getFullYear()} CivicaX. An independent project, not an official warning service. Always follow evacuation orders from the district administration.</span>
        <a href="https://github.com/akshayjadhav237237-cmd/CivicaX" className="inline-flex items-center gap-1.5 hover:text-lp-fg" target="_blank" rel="noreferrer"><Github className="h-3.5 w-3.5" />Source</a>
      </div>
    </footer>
  );
}
