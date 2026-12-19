import { Waves, Mountain, CircleAlert, House, Siren } from 'lucide-react';
import { useState, useEffect } from 'react';

const LAYER_DEFS = [
  { key: 'floodStreets',  icon: Waves, label: 'Flood Streets' },
  { key: 'landslideRisk', icon: Mountain, label: 'Landslide Risk' },
  { key: 'alertZones',   icon: CircleAlert, label: 'Alert Zones' },
  { key: 'safeZones',    icon: House, label: 'Safe Zones' },
  { key: 'activeAlerts', icon: Siren, label: 'Active Alerts' },
];

const defaultLayers = {
  floodStreets: true,
  landslideRisk: true,
  alertZones: true,
  safeZones: true,
  activeAlerts: true,
};

export function MapLayerControls({ onChange }) {
  const [layers, setLayers] = useState(() => {
    try {
      const saved = localStorage.getItem('civicax-map-layers');
      return saved ? JSON.parse(saved) : defaultLayers;
    } catch {
      return defaultLayers;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('civicax-map-layers', JSON.stringify(layers));
    } catch {
      // ignore storage errors
    }
    if (onChange) onChange(layers);
  }, [layers]);

  const toggle = (key) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div
      style={{
        background: 'var(--bg-card)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        border: '1px solid var(--bg-card-border)',
        borderRadius: 16,
        padding: '12px 14px',
        minWidth: 180,
        boxShadow: 'var(--shadow)',
        zIndex: 1000,
      }}
    >
      <div
        style={{
          fontWeight: 700,
          fontSize: 11,
          color: 'var(--text-muted)',
          marginBottom: 8,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
        }}
      >
        Map Layers
      </div>

      {LAYER_DEFS.map((def) => (
        <div
          key={def.key}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '6px 0',
            borderBottom: '1px solid var(--divider)',
          }}
        >
          <span style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <def.icon className="h-3.5 w-3.5" aria-hidden="true" /> {def.label}
          </span>

          <button
            onClick={() => toggle(def.key)}
            aria-label={`Toggle ${def.label}`}
            aria-pressed={layers[def.key]}
            style={{
              width: 36,
              height: 20,
              borderRadius: 10,
              background: layers[def.key] ? '#3B82F6' : '#CBD5E1',
              border: 'none',
              cursor: 'pointer',
              position: 'relative',
              transition: 'background 0.2s',
              flexShrink: 0,
            }}
          >
            <div
              style={{
                width: 16,
                height: 16,
                borderRadius: '50%',
                background: 'white',
                position: 'absolute',
                top: 2,
                left: layers[def.key] ? 18 : 2,
                transition: 'left 0.2s',
              }}
            />
          </button>
        </div>
      ))}
    </div>
  );
}
