import { useEffect } from 'react';
import { LandingNav } from '../components/landing/LandingNav';
import { Hero } from '../components/landing/Hero';
import { EngineSimulator } from '../components/landing/EngineSimulator';
import { PipelineScroll } from '../components/landing/PipelineScroll';
import { SourcesMarquee, Story, Pillars, Roles, FinalCTA, LandingFooter } from '../components/landing/sections';
import { CursorFollower, useLenis } from '../components/landing/interactive';

export function LandingPage() {
  useLenis();
  useEffect(() => {
    const prev = document.title;
    document.title = 'CivicaX — Know the river before it rises';
    return () => { document.title = prev; };
  }, []);

  return (
    <div className="dark cx-native min-h-screen bg-[#04060c] font-sans text-slate-200 antialiased selection:bg-azure-500/40 selection:text-white">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-black">Skip to content</a>
      <CursorFollower />
      <LandingNav />
      <main id="main">
        <Hero />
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
