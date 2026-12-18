import {
  Construction, Lightbulb, Trash2, Droplet, Droplets, Wrench,
  Ambulance, Siren, Flame, LifeBuoy, Stethoscope, Ship, AlertTriangle,
} from 'lucide-react';

/** Icons for civic issue categories and emergency services (drawn icons, not emoji). */
const CATEGORY_ICON = {
  pothole: Construction,
  broken_streetlight: Lightbulb,
  waste_management: Trash2,
  drainage: Droplet,
  water_supply: Droplets,
  other: Wrench,
};

const SERVICE_ICON = {
  ambulance: Ambulance,
  police: Siren,
  fire: Flame,
  rescue: LifeBuoy,
  medical: Stethoscope,
  flood_rescue: Ship,
};

export function CategoryIcon({ category, className = 'h-5 w-5' }) {
  const Icon = CATEGORY_ICON[category] || Wrench;
  return <Icon className={className} aria-hidden="true" />;
}

export function ServiceIcon({ type, className = 'h-5 w-5' }) {
  const Icon = SERVICE_ICON[type] || AlertTriangle;
  return <Icon className={className} aria-hidden="true" />;
}
