import { NavLink } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTranslation } from '../../i18n';
import { flatNav } from './navConfig';

const SHORT = { '/dashboard': 'Home', '/emergency': 'Flood map', '/civic': 'Civic', '/safety': 'Safety' };

/** Bottom tab bar on phones: four primary destinations + "More" (opens the full drawer). */
export function MobileTabBar({ onMore }) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const items = flatNav(user?.role || 'citizen').filter((i) => i.mobile).slice(0, 4);

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 flex h-[calc(64px+env(safe-area-inset-bottom))] items-start justify-around border-t px-1 pb-[env(safe-area-inset-bottom)] md:hidden"
      style={{ background: 'var(--bg-nav)', borderColor: 'var(--divider)', backdropFilter: 'var(--glass-blur-nav)', WebkitBackdropFilter: 'var(--glass-blur-nav)' }}
      aria-label="Primary"
    >
      {items.map((item) => (
        <NavLink key={item.path} to={item.path}
          className="flex h-16 flex-1 flex-col items-center justify-center gap-1 text-[10.5px] font-medium"
          style={({ isActive }) => ({ color: isActive ? 'var(--color-primary)' : 'var(--text-muted)' })}
        >
          {({ isActive }) => (
            <>
              <span className={`grid h-7 w-12 place-items-center rounded-full transition-colors ${isActive ? 'bg-azure-500/15' : ''}`}>
                <item.icon className="h-[19px] w-[19px]" />
              </span>
              {SHORT[item.path] || t(item.key, null, item.label)}
            </>
          )}
        </NavLink>
      ))}
      <button type="button" onClick={onMore} className="flex h-16 flex-1 flex-col items-center justify-center gap-1 text-[10.5px] font-medium" style={{ color: 'var(--text-muted)' }}>
        <span className="grid h-7 w-12 place-items-center rounded-full"><Menu className="h-[19px] w-[19px]" /></span>
        {t('common.more', null, 'More')}
      </button>
    </nav>
  );
}
