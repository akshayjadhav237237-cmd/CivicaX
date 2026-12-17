import { useEffect } from 'react';
import { LandingNav } from '../components/landing/LandingNav';
import { Hero } from '../components/landing/Hero';
import { EngineSimulator } from '../components/landing/EngineSimulator';
import { PipelineScroll } from '../components/landing/PipelineScroll';
import { SourcesMarquee, Story, Pillars, Roles, FinalCTA, LandingFooter } from '../components/landing/sections';
import { CursorFollower, ScrollProgress, useLenis } from '../components/landing/interactive';
import { useThemeStore } from '../stores/themeStore';

export function LandingPage() {
  useLenis();
  const isDark = useThemeStore((s) => s.isDark);
  useEffect(() => {
    const prev = document.title;
    document.title = 'CivicaX — Know the river before it rises';
    return () => { document.title = prev; };
  }, []);

  return (
    <div className={`lp cx-native min-h-screen bg-lp-bg font-sans text-lp-text antialiased selection:bg-azure-500/30 ${isDark ? 'dark' : ''}`}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-full focus:bg-lp-fg focus:px-4 focus:py-2 focus:text-lp-bg">Skip to content</a>
      <ScrollProgress />
      <CursorFollower />
      <LandingNav />
      <main id="main">
        <Hero dark={isDark} />
        <SourcesMarquee />
        <Story />
        <EngineSimulator />
        <PipelineScroll />
        <Pillars />
        <Roles />
        <FinalCTA />
      </main>
      <LandingFooter />
    </div>
  );
}

export default LandingPage;
