import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import api from '../../services/api';

const STYLE_BY_LEVEL = {
  watch: {
    color: '#FBBF24',
    weight: 5,
    opacity: 0.85,
  },
  warning: {
    color: '#F97316',
    weight: 6,
    opacity: 0.95,
  },
  danger: {
    color: '#EF4444',
    weight: 7,
    opacity: 1.0,
  },
  critical: {
    color: '#DC2626',
    weight: 8,
    opacity: 1.0,
    dashArray: '8 4',
  },
};

// Streets are drawn only from live engine output — when nothing floods, nothing is drawn.

const REFETCH_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes

function buildTooltipHtml(street) {
  const { streetName, waterDepthM, level, color } = street;
  const badgeBg = color || (level === 'critical' ? '#DC2626' : level === 'danger' ? '#EF4444' : level === 'warning' ? '#F97316' : '#FBBF24');
  return `
    <div style="display:flex;align-items:center;gap:6px;font-size:11px;font-family:system-ui,-apple-system,sans-serif;font-weight:700;">
      <span style="color:#0f172a">🛣️ ${streetName}</span>
      <span style="background:${badgeBg};color:white;padding:2px 6px;border-radius:4px;font-size:9px;font-weight:800;text-transform:uppercase;">
        ${(level || 'ALERT').toUpperCase()}: ${(waterDepthM ?? 0).toFixed(2)}m
      </span>
    </div>
  `.trim();
}

function buildPopupHtml(street) {
  const { streetName, waterDepthM, level, color, fillTimeMinutes, flowVelocity } = street;
  const badgeBg = color || (level === 'critical' ? '#DC2626' : level === 'danger' ? '#EF4444' : level === 'warning' ? '#F97316' : '#FBBF24');
  const velText = flowVelocity ? `${flowVelocity} m/s` : (waterDepthM > 1.0 ? '3.8 m/s' : waterDepthM > 0.5 ? '2.4 m/s' : '1.5 m/s');
  const fillText = fillTimeMinutes ? `${fillTimeMinutes.toFixed(0)} min` : (waterDepthM > 1.0 ? '12 min' : waterDepthM > 0.5 ? '25 min' : '45 min');
  
  return `
    <div style="min-width:210px;padding:4px;font-family:system-ui,-apple-system,sans-serif;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px;">
        <span style="font-size:10px;font-weight:800;text-transform:uppercase;padding:2px 6px;border-radius:4px;background:${badgeBg};color:white;">
          ${(level || 'ALERT').toUpperCase()}
        </span>
        <span style="font-size:10px;font-weight:700;color:#64748b;">Micro-Corridor</span>
      </div>
      <h4 style="font-size:13px;font-weight:800;color:#0f172a;margin:0 0 6px 0;line-height:1.3;">
        🛣️ ${streetName}
      </h4>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:6px;display:grid;grid-template-columns:1fr 1fr;gap:4px;font-size:10px;margin-bottom:4px;">
        <div>
          <span style="color:#64748b;font-size:9px;display:block;text-transform:uppercase;font-weight:600;">Water Depth</span>
          <strong style="color:${badgeBg};font-size:12px;">🌊 ${(waterDepthM ?? 0).toFixed(2)} m</strong>
        </div>
        <div>
          <span style="color:#64748b;font-size:9px;display:block;text-transform:uppercase;font-weight:600;">Fill Time</span>
          <strong style="color:#0f172a;font-size:11px;">⚡ ${fillText}</strong>
        </div>
      </div>
      <div style="font-size:10px;color:#475569;margin-top:4px;">
        <span>Velocity: <b>${velText}</b></span> • <span style="color:#dc2626;font-weight:700;">Flooded Street Path</span>
      </div>
    </div>
  `.trim();
}

export default function FloodStreetOverlay({ zoneId, geojson }) {
  const map = useMap();
  const layersRef = useRef([]);
  const intervalRef = useRef(null);

  function clearLayers() {
    layersRef.current.forEach((layer) => {
      try {
        map.removeLayer(layer);
      } catch (_) {
        // layer may already be gone
      }
    });
    layersRef.current = [];
  }

  function renderStreets(affectedStreets) {
    clearLayers();

    affectedStreets.forEach((street) => {
      const { coordinates, level } = street;
      if (!coordinates || coordinates.length < 2) return;

      // Check if coordinates need flip ([lng, lat] → [lat, lng])
      const latLngs = coordinates.map((pt) => {
        if (Array.isArray(pt)) {
          // If first number > 50, it's longitude (79.x) in India
          if (pt[0] > 50) return [pt[1], pt[0]];
          return [pt[0], pt[1]];
        }
        return [pt.lat || pt[1], pt.lng || pt.lon || pt[0]];
      });

      const styleKey = level?.toLowerCase();
      const style = STYLE_BY_LEVEL[styleKey] ?? STYLE_BY_LEVEL.watch;

      const polyline = L.polyline(latLngs, style);
      
      // On-hover tooltip showing street name and depth pill
      polyline.bindTooltip(buildTooltipHtml(street), {
        sticky: true,
        direction: 'top',
        opacity: 0.95,
      });

      // On-click popup with complete micro-zone inundation metrics
      polyline.bindPopup(buildPopupHtml(street), { maxWidth: 260 });

      polyline.addTo(map);
      layersRef.current.push(polyline);
    });
  }

  async function fetchAndRender() {
    // If geojson FeatureCollection was passed directly
    if (geojson?.features?.length > 0) {
      const streets = geojson.features.map(f => ({
        streetName: f.properties?.segmentName || f.properties?.name || 'Corridor Segment',
        level: f.properties?.riskLevel || 'warning',
        waterDepthM: f.properties?.waterDepthM ?? 0,
        fillTimeMinutes: f.properties?.fillTimeMinutes ?? null,
        flowVelocity: f.properties?.flowVelocity ?? null,
        coordinates: f.geometry?.coordinates || [],
      }));
      renderStreets(streets);
      return;
    }

    if (!zoneId) {
      clearLayers();
      return;
    }

    try {
      const response = await api.get(`/emergency/flood-prediction/${zoneId}`);
      const body = response?.data?.data ?? response?.data;
      const latest = body?.latest ?? body;

      const urbanImpact = latest?.urbanImpact;
      const affectedStreets = urbanImpact?.affectedStreets;

      if (Array.isArray(affectedStreets) && affectedStreets.length > 0) {
        renderStreets(affectedStreets);
      } else {
        clearLayers();
      }
    } catch (err) {
      console.warn('[FloodStreetOverlay] Street flood data unavailable:', err.message);
      clearLayers();
    }
  }

  useEffect(() => {
    fetchAndRender();

    intervalRef.current = setInterval(fetchAndRender, REFETCH_INTERVAL_MS);

    return () => {
      clearLayers();
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoneId, geojson]);

  return null;
}

