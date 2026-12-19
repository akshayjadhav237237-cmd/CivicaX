import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { LandingNav } from '../../components/landing/LandingNav';
import { LandingFooter } from '../../components/landing/sections';
import { useThemeStore } from '../../stores/themeStore';

export const INFO_LINKS = [
  { to: '/how-it-works', label: 'How the forecast works' },
  { to: '/about', label: 'About' },
  { to: '/privacy', label: 'Privacy' },
];

/** Plain reading layout for the public pages (about, method, privacy). */
export function InfoLayout({ title, docTitle, description, updated, children }) {
  const isDark = useThemeStore((s) => s.isDark);

  useEffect(() => {
    const prevTitle = document.title;
    const meta = document.querySelector('meta[name="description"]');
    const prevDesc = meta?.getAttribute('content');
    document.title = `${docTitle || title} · CivicaX`;
    if (meta && description) meta.setAttribute('content', description);
    window.scrollTo(0, 0);
    return () => {
      document.title = prevTitle;
      if (meta && prevDesc) meta.setAttribute('content', prevDesc);
    };
  }, [title, docTitle, description]);

  return (
    <div className={`lp cx-native min-h-screen bg-lp-bg font-sans text-lp-text antialiased ${isDark ? 'dark' : ''}`}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-full focus:bg-lp-fg focus:px-4 focus:py-2 focus:text-lp-bg">Skip to content</a>
      <LandingNav links={INFO_LINKS} />
      <main id="main" className="mx-auto max-w-[720px] px-5 pb-24 pt-32 sm:px-8 sm:pt-40">
        <h1 className="text-[clamp(2rem,4.5vw,3rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-lp-fg">{title}</h1>
        {updated && <p className="mt-3 text-[13.5px] text-lp-faint">Last updated {updated}</p>}
        <div className="info-prose mt-10">{children}</div>
        <nav aria-label="More about CivicaX" className="mt-16 flex flex-wrap gap-2 border-t border-lp-ink/10 pt-8">
          {INFO_LINKS.map((l) => (
            <Link key={l.to} to={l.to} className="rounded-full border border-lp-ink/15 px-4 py-2 text-[14px] text-lp-muted transition-colors hover:text-lp-fg">{l.label}</Link>
          ))}
        </nav>
      </main>
      <LandingFooter />
    </div>
  );
}

/** The notice every public page carries: this is not a government warning. */
export function OfficialNotice() {
  return (
    <aside className="my-8 rounded-2xl border border-amber-500/30 bg-amber-500/[0.07] p-5 text-[15px] leading-relaxed text-lp-text">
      <p className="font-semibold text-lp-fg">CivicaX is not an official warning service.</p>
      <p className="mt-2">
        It is an independent tool. Its forecasts can be wrong. If the District Disaster Management Authority, SDRF, the police or
        temple authorities tell you to move, move, whatever CivicaX shows. In an emergency call <a href="tel:112">112</a>, or the
        state disaster control room on <a href="tel:1070">1070</a>.
      </p>
    </aside>
  );
}
