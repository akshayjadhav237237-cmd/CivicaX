import {
  LayoutDashboard, AlertTriangle, HardHat, ShieldAlert, Building2, History, Users, Settings,
  FileSpreadsheet, Satellite, Navigation, Siren, Tent, UserSearch,
} from 'lucide-react';

const ALL = ['citizen', 'responder', 'department_op', 'government', 'admin'];
const STAFF = ['responder', 'department_op', 'government', 'admin'];

/** Navigation, grouped. `key` is the i18n key, `label` its English fallback. */
export const NAV_GROUPS = [
  {
    id: 'overview', label: 'Overview',
    items: [
      { key: 'nav.dashboard', label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, roles: ALL, mobile: true },
      { key: 'nav.alerts', label: 'Alerts', path: '/alerts', icon: History, roles: ALL },
    ],
  },
  {
    id: 'respond', label: 'Flood response',
    items: [
      { key: 'nav.field', label: 'Field operations', path: '/field', icon: Siren, roles: ['responder', 'government', 'admin'] },
      { key: 'nav.emergency', label: 'Flood map', path: '/emergency', icon: AlertTriangle, roles: ALL, mobile: true },
      { key: 'nav.evacuation', label: 'Evacuation routes', path: '/evacuation', icon: Navigation, roles: ALL },
      { key: 'nav.relief', label: 'Relief camps', path: '/relief', icon: Tent, roles: ALL },
      { key: 'nav.missing', label: 'Missing persons', path: '/missing', icon: UserSearch, roles: ALL },
      { key: 'nav.satellite', label: 'Satellite imagery', path: '/satellite', icon: Satellite, roles: ALL },
    ],
  },
  {
    id: 'community', label: 'Community',
    items: [
      { key: 'nav.civic', label: 'Civic issues', path: '/civic', icon: HardHat, roles: ALL, mobile: true },
      { key: 'nav.safety', label: 'Safety watch', path: '/safety', icon: ShieldAlert, roles: ALL, mobile: true },
      { key: 'nav.damage_assessment', label: 'Damage reports', path: '/damage-assessment', icon: FileSpreadsheet, roles: ALL },
    ],
  },
  {
    id: 'command', label: 'Government',
    items: [
      { key: 'nav.government', label: 'Control room', path: '/government', icon: Building2, roles: ['government', 'admin', 'department_op'] },
      { key: 'nav.admin', label: 'Admin', path: '/admin', icon: Users, roles: ['admin'] },
    ],
  },
  {
    id: 'account', label: 'Account',
    items: [
      { key: 'nav.profile', label: 'Profile & settings', path: '/profile', icon: Settings, roles: ALL },
    ],
  },
];

export const ROLE_LABEL = {
  citizen: 'Citizen',
  responder: 'Responder',
  department_op: 'Department',
  government: 'Government',
  admin: 'Administrator',
};

export function navForRole(role) {
  return NAV_GROUPS
    .map((g) => ({ ...g, items: g.items.filter((i) => i.roles.includes(role)) }))
    .filter((g) => g.items.length);
}

export const flatNav = (role) => navForRole(role).flatMap((g) => g.items);

export const PAGE_TITLES = Object.fromEntries(NAV_GROUPS.flatMap((g) => g.items.map((i) => [i.path, i])));

export const isStaff = (role) => STAFF.includes(role);
