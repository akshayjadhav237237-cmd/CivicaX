import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { MobileTabBar } from './MobileTabBar';
import { useRiskStore } from '../../stores/riskStore';
import { useAuth } from '../../hooks/useAuth';
import { SOSButton } from '../sos/SOSButton';

export function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const fetchRisk = useRiskStore((s) => s.fetchRisk);
  const { user } = useAuth();

  // Close the mobile drawer on navigation (state adjusted during render, as React recommends)
  const [path, setPath] = useState(location.pathname);
  if (path !== location.pathname) {
    setPath(location.pathname);
    setMenuOpen(false);
  }

  // Live basin risk for the whole shell; the socket keeps it fresh in between
  useEffect(() => {
    fetchRisk({ force: true });
    const i = setInterval(() => fetchRisk(), 120000);
    return () => clearInterval(i);
  }, [fetchRisk]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <div className="flex h-[100dvh] overflow-hidden" style={{ background: 'var(--bg-base)' }}>
      <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-full focus:bg-azure-600 focus:px-4 focus:py-2 focus:text-white">
        Skip to content
      </a>
      <Sidebar />

      <div className="relative flex h-full w-full min-w-0 flex-1 flex-col overflow-hidden md:ml-[var(--sidebar-width)]">
        <TopBar />
        <main id="main" tabIndex={-1} className="outline-none flex-1 overflow-y-auto overflow-x-hidden p-4 pb-28 sm:p-6 md:pb-8 lg:p-8">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="mx-auto flex h-full w-full max-w-[1480px] flex-col"
          >
            <Outlet />
          </motion.div>
        </main>
      </div>

      <AnimatePresence>
        {menuOpen && (
          <>
            <motion.div key="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMenuOpen(false)}
              className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm md:hidden" />
            <motion.div key="drawer" initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ type: 'spring', damping: 30, stiffness: 300 }}
              className="fixed bottom-0 left-0 top-0 z-50 w-[min(86vw,300px)] shadow-2xl md:hidden">
              <Sidebar mobile onNavigate={() => setMenuOpen(false)} />
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <MobileTabBar onMore={() => setMenuOpen(true)} />
      {user?.role === 'citizen' && <SOSButton />}
    </div>
  );
}
