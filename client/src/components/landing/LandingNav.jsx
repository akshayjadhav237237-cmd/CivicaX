import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { motion, AnimatePresence, useScroll, useMotionValueEvent } from 'framer-motion';
import { Menu, X, ArrowUpRight, Sun, Moon } from 'lucide-react';
import { Magnetic } from './interactive';
import { useAuthStore } from '../../stores/authStore';
import { Logo } from '../brand/Logo';
import { useThemeStore } from '../../stores/themeStore';
import { LanguageToggle } from '../ui/LanguageToggle';

export { Logo } from '../brand/Logo';

const LINKS = [
  { href: '#engine', label: 'Engine' },
  { href: '#how', label: 'How it works' },
  { href: '#platform', label: 'Platform' },
  { href: '#roles', label: 'Roles' },
];

export function LandingNav({ links = LINKS }) {
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isDark = useThemeStore((s) => s.isDark);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);
  useMotionValueEvent(scrollY, 'change', (v) => setScrolled(v > 40));

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);

  return (
    <header className="fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-3 sm:pt-4">
      <motion.nav
        initial={{ y: -30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        className={`flex w-full max-w-[1100px] items-center justify-between rounded-full border py-2 pl-4 pr-2 transition-[background-color,border-color,box-shadow] duration-500 ${
          scrolled ? 'lp-glass shadow-[0_10px_40px_-14px_rgba(0,0,0,0.35)]' : 'border-transparent bg-transparent'
        }`}
        aria-label="Main"
      >
        <Link to="/" aria-label="CivicaX home" className="text-lp-fg"><Logo /></Link>

        <div className="hidden items-center gap-1 md:flex">
          {links.map((l) => (
            <NavItem key={l.href || l.to} link={l} className="rounded-full px-3.5 py-2 text-[14px] text-lp-muted transition-colors hover:bg-lp-ink/[0.06] hover:text-lp-fg" />
          ))}
        </div>

        <div className="hidden items-center gap-2 md:flex">
          <LanguageToggle className="text-lp-muted hover:bg-lp-ink/[0.06] hover:text-lp-fg" />
          <ThemeToggle isDark={isDark} onToggle={toggleTheme} />
          {isAuthenticated ? (
            <Magnetic strength={0.2}>
              <Link to="/dashboard" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-lp-fg px-5 text-[14px] font-medium text-lp-bg hover:bg-lp-cta-hover">
                Open dashboard <ArrowUpRight className="h-4 w-4" />
              </Link>
            </Magnetic>
          ) : (
            <>
              <Link to="/login" className="rounded-full px-4 py-2 text-[14px] text-lp-text transition-colors hover:text-lp-fg">Sign in</Link>
              <Magnetic strength={0.2}>
                <Link to="/register" className="inline-flex h-10 items-center rounded-full bg-lp-fg px-5 text-[14px] font-medium text-lp-bg transition-colors hover:bg-lp-cta-hover">
                  Get started
                </Link>
              </Magnetic>
            </>
          )}
        </div>

        <div className="flex items-center gap-1 md:hidden">
          <LanguageToggle className="text-lp-muted hover:bg-lp-ink/[0.06] hover:text-lp-fg" />
          <ThemeToggle isDark={isDark} onToggle={toggleTheme} />
          <button type="button" onClick={() => setOpen((o) => !o)} className="grid h-10 w-10 place-items-center rounded-full text-lp-fg" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open}>
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </motion.nav>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
            className="lp-glass absolute inset-x-3 top-[70px] rounded-3xl border p-3 md:hidden"
          >
            {links.map((l) => (
              <NavItem key={l.href || l.to} link={l} onClick={() => setOpen(false)} className="block rounded-2xl px-4 py-3 text-[15px] text-lp-text hover:bg-lp-ink/[0.05]" />
            ))}
            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-lp-ink/10 pt-3">
              {isAuthenticated ? (
                <Link to="/dashboard" className="col-span-2 rounded-full bg-lp-fg py-3 text-center text-[15px] font-medium text-lp-bg">Open dashboard</Link>
              ) : (
                <>
                  <Link to="/login" className="rounded-full border border-lp-ink/15 py-3 text-center text-[15px] text-lp-fg">Sign in</Link>
                  <Link to="/register" className="rounded-full bg-lp-fg py-3 text-center text-[15px] font-medium text-lp-bg">Get started</Link>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

/** In-page anchors on the home page, router links on the other public pages. */
function NavItem({ link, ...props }) {
  if (!link.to) return <a href={link.href} {...props}>{link.label}</a>;
  return (
    <NavLink to={link.to} {...props} className={({ isActive }) => `${props.className}${isActive ? ' !text-lp-fg' : ''}`}>
      {link.label}
    </NavLink>
  );
}

/** Sun ⇄ moon switch; the 3D valley blends between day and night with it. */
function ThemeToggle({ isDark, onToggle }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="relative grid h-10 w-10 place-items-center overflow-hidden rounded-full text-lp-muted transition-colors hover:bg-lp-ink/[0.06] hover:text-lp-fg"
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Light theme' : 'Dark theme'}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={isDark ? 'moon' : 'sun'}
          initial={{ y: 14, opacity: 0, rotate: -40 }}
          animate={{ y: 0, opacity: 1, rotate: 0 }}
          exit={{ y: -14, opacity: 0, rotate: 40 }}
          transition={{ duration: 0.25 }}
        >
          {isDark ? <Moon className="h-[18px] w-[18px]" /> : <Sun className="h-[18px] w-[18px]" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
