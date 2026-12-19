import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, CircleMarker, Polyline } from 'react-leaflet';
import L from 'leaflet';
import { ShieldAlert, AlertTriangle, Crosshair, MapPin, Truck, HelpCircle, Activity, ChevronDown } from 'lucide-react';
import api from '../../services/api';
import FloodStreetOverlay from '../emergency/FloodStreetOverlay';
import LandslideOverlay from '../emergency/LandslideOverlay';
import { ZonePolygons } from '../emergency/ZonePolygons';

// Fix Leaflet Vite marker path issue
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

// Custom Icons for specialized map symbols
const sosIcon = L.divIcon({
  className: 'custom-sos-icon',
  html: `<div class="relative flex h-6 w-6">
    <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
    <span class="relative inline-flex rounded-full h-6 w-6 bg-red-600 border border-white flex items-center justify-center text-[10px] text-white font-bold font-sans">SOS</span>
  </div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12]
});

const dispatchIcon = L.divIcon({
  className: 'custom-dispatch-icon',
  html: `<div class="relative flex h-6 w-6">
    <span class="relative inline-flex rounded-full h-6 w-6 bg-blue-500 border border-white flex items-center justify-center text-[10px] text-white font-bold font-sans"></span>
  </div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12]
});

const closureIcon = L.divIcon({
  className: 'custom-closure-icon',
  html: `<div class="relative flex h-6 w-6">
    <span class="relative inline-flex rounded-full h-6 w-6 bg-orange-600 border border-white flex items-center justify-center text-[10px] text-white font-bold font-sans"></span>
  </div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 12]
});

const LAYER_LABELS = {
  floodStreets: 'Flooded streets',
  landslideRisk: 'Landslide risk',
  zoneRisk: 'Zone alerts',
  safeZones: 'Safe zones',
  activeAlerts: 'Active alerts',
  dispatchUnits: 'Teams sent',
  sosPanic: 'SOS calls',
  roadClosures: 'Road closures',
};

export function GovernmentSituationMap({ socket }) {
  const defaultCenter = [30.735, 79.067]; // Kedarnath Centroid
  
  const [showLayers, setShowLayers] = useState(() => typeof window === 'undefined' || window.matchMedia('(min-width: 640px)').matches);
  const [layers, setLayers] = useState({
    floodStreets: true,
    landslideRisk: true,
    zoneRisk: true,
    safeZones: true,
    activeAlerts: true,
    dispatchUnits: true,
    sosPanic: true,
    roadClosures: true
  });

  const [activeAlerts, setActiveAlerts] = useState([]);
  const [safeZones, setSafeZones] = useState([]);
  const [dispatches, setDispatches] = useState([]);
  const [sosSignals, setSosSignals] = useState([]);
  const [roadClosures, setRoadClosures] = useState([]);
  const [floodStreetsData, setFloodStreetsData] = useState(null);

  const fetchMapData = async () => {
    // Each layer loads on its own, so one forbidden or failing layer never blanks the others.
    const [alertsRes, safeZonesRes, dispatchesRes, sosRes, closuresRes, floodRes] = await Promise.allSettled([
      api.get('/emergency/alerts/active'),
      api.get('/emergency/safe-zones'),
      api.get('/government/dispatches'),
      api.get('/sos/active'),
      api.get('/roads/closures'),
      api.get('/emergency/flood-risk'),
    ]);
    const data = (r) => (r.status === 'fulfilled' ? r.value.data?.data : null);
    setActiveAlerts(data(alertsRes) || []);
    setSafeZones(data(safeZonesRes) || []);
    setDispatches(data(dispatchesRes) || []);
    setSosSignals(data(sosRes) || []);
    setRoadClosures(data(closuresRes) || []);
    const segments = data(floodRes)?.floodZoneRisks;
    if (Array.isArray(segments)) {
      setFloodStreetsData({
        type: 'FeatureCollection',
        features: segments.map((segment) => ({ type: 'Feature', geometry: segment.geometry, properties: { ...segment } })),
      });
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async load; state is set once the requests resolve
    fetchMapData();
    if (!socket) return undefined;

    const handlers = {
      'dispatch:new': (d) => setDispatches((prev) => [d, ...prev]),
      'dispatch:status-update': ({ id, status }) => setDispatches((prev) => prev.map((d) => (d.id === id ? { ...d, status } : d))),
      'sos:new': (sos) => setSosSignals((prev) => [sos, ...prev.filter((x) => x.id !== sos.id)]),
      'sos:resolved': ({ id }) => setSosSignals((prev) => prev.filter((x) => x.id !== id)),
      'road:blockage': (c) => setRoadClosures((prev) => [c, ...prev.filter((x) => x.id !== c.id)]),
      'road:cleared': ({ id }) => setRoadClosures((prev) => prev.filter((c) => c.id !== id)),
      'zone:flood-prediction': (prediction) => {
        if (prediction.floodZoneRisks) {
          setFloodStreetsData({
            type: 'FeatureCollection',
            features: prediction.floodZoneRisks.map((segment) => ({ type: 'Feature', geometry: segment.geometry, properties: { ...segment } })),
          });
        }
      },
    };
    Object.entries(handlers).forEach(([ev, fn]) => socket.on(ev, fn));
    return () => Object.entries(handlers).forEach(([ev, fn]) => socket.off(ev, fn));
  }, [socket]);

  return (
    <div className="relative w-full h-[500px] rounded-2xl overflow-hidden border border-slate-200/20 dark:border-slate-800/40">
      <MapContainer
        center={defaultCenter}
        zoom={13}
        className="w-full h-full z-0"
        scrollWheelZoom={false}
      >
        <TileLayer
          attribution='&copy; <a href="https://osm.org/copyright">OSM</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          className="dark:invert dark:hue-rotate-[180deg] dark:brightness-[0.8] dark:contrast-[1.2]"
        />

        {/* 1. Zone risk polygons */}
        {layers.zoneRisk && activeAlerts.map(alert => alert.zone?.geojson && (
          <ZonePolygons key={alert.id} alertLevel={alert.level} geojson={alert.zone.geojson} />
        ))}

        {/* 2. Flood street-level overlays */}
        {layers.floodStreets && floodStreetsData && (
          <FloodStreetOverlay geojson={floodStreetsData} />
        )}

        {/* 3. Landslide Risk areas */}
        {layers.landslideRisk && (
          <LandslideOverlay />
        )}

        {/* 4. Active Emergency Alert Markers */}
        {layers.activeAlerts && activeAlerts.map((alert) => {
          if (!alert.zone?.geojson?.coordinates?.[0]?.[0]) return null;
          const [lng, lat] = alert.zone.geojson.coordinates[0][0]; // centroid stub
          return (
            <Marker key={alert.id} position={[lat, lng]} title={alert.title}>
              <Popup>
                <div className="p-2 max-w-[200px]">
                  <h4 className="font-bold flex items-center gap-1 text-sm text-red-600">
                    <ShieldAlert size={14} /> {alert.title}
                  </h4>
                  <p className="text-xs mt-1 text-slate-600 dark:text-slate-300">{alert.description}</p>
                </div>
              </Popup>
            </Marker>
          );
        })}

        {/* 5. Safe Zones & Relief Camps */}
        {layers.safeZones && safeZones.map((sz) => (
          <CircleMarker
            key={sz.id}
            center={[sz.latitude, sz.longitude]}
            radius={8}
            pathOptions={{
              fillColor: sz.status === 'at_capacity' ? '#EF4444' : '#10B981',
              color: '#FFFFFF',
              weight: 2,
              fillOpacity: 0.9
            }}
          >
            <Popup>
              <div className="p-1">
                <h4 className="font-bold text-sm text-slate-800">{sz.name}</h4>
                <p className="text-xs text-slate-600 mt-0.5">Capacity: {sz.capacity} residents</p>
                <span className={`inline-block px-2 py-0.5 mt-1 rounded text-[10px] font-semibold text-white ${
                  sz.status === 'at_capacity' ? 'bg-red-500' : 'bg-emerald-500'
                }`}>
                  {sz.status === 'at_capacity' ? 'At Capacity' : 'Relief Camp Available'}
                </span>
              </div>
            </Popup>
          </CircleMarker>
        ))}

        {/* 6. Active SOS Panic Signals (Pulsing Red) */}
        {layers.sosPanic && sosSignals.map((sos) => (
          <Marker key={sos.id} position={[sos.latitude, sos.longitude]} icon={sosIcon} title="SOS call">
            <Popup>
              <div className="p-2 max-w-[220px]">
                <div className="flex items-center gap-1.5 text-red-600 font-bold text-sm">
                  <Activity className="animate-pulse" size={16} /> ACTIVE SOS SIGNAL
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 font-semibold mt-1">"{sos.message}"</p>
                <span className="text-[9px] text-slate-500 mt-2 block">Triggered: {new Date(sos.createdAt).toLocaleTimeString()}</span>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* 7. Active Emergency Dispatches (Truck icon) */}
        {layers.dispatchUnits && dispatches.map((disp) => (
          <Marker key={disp.id} position={[disp.destinationLat, disp.destinationLng]} icon={dispatchIcon} title="Team sent">
            <Popup>
              <div className="p-1.5 max-w-[200px]">
                <h4 className="font-bold text-blue-600 text-sm flex items-center gap-1">
                  <Truck size={14} /> Dispatch Active
                </h4>
                <p className="text-xs text-slate-700 mt-1 capitalize font-semibold">
                  Unit: {(disp?.serviceType || 'dispatch').replace(/_/g, ' ')} x{disp?.quantity || 1}
                </p>
                <p className="text-[10px] text-slate-500">Status: {disp?.status || 'dispatched'}</p>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* 8. Road Closures (Orange closure icon / Polyline overlay) */}
        {layers.roadClosures && roadClosures.map((closure) => (
          <Marker key={closure.id} position={[closure.latitude, closure.longitude]} icon={closureIcon} title="Road closure">
            <Popup>
              <div className="p-1.5 max-w-[200px]">
                <h4 className="font-bold text-orange-600 text-sm flex items-center gap-1">
                  <AlertTriangle size={14} /> Road Blockage
                </h4>
                <p className="text-xs font-semibold text-slate-700 mt-1">{closure.roadName}</p>
                <p className="text-xs text-slate-600">Type: {closure.blockageType} ({closure.severity})</p>
                <span className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-bold mt-1 text-white ${
                  closure.status === 'cleared' ? 'bg-emerald-500' : 'bg-orange-500'
                }`}>
                  {closure.status === 'cleared' ? 'Cleared' : 'Blocked'}
                </span>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>

      {/* Floating layer panel: open on wide screens, folded into a button on phones so the map stays visible */}
      <div className="absolute top-4 right-4 z-[999] bg-white/80 dark:bg-slate-900/90 backdrop-blur-md rounded-xl border border-slate-200/30 dark:border-slate-800/40 shadow-xl max-w-[200px]">
        <button
          type="button"
          onClick={() => setShowLayers((v) => !v)}
          aria-expanded={showLayers}
          className="flex min-h-10 w-full items-center gap-1.5 px-4 py-2.5 font-bold text-xs text-slate-700 dark:text-slate-200 uppercase tracking-wider"
        >
          <Crosshair size={12} /> {showLayers ? 'Map layers' : 'Layers'}
          <ChevronDown size={14} className={`ml-auto transition-transform ${showLayers ? 'rotate-180' : ''}`} />
        </button>
        {showLayers && (
          <div className="space-y-1 border-t border-slate-200/20 px-4 pb-3 pt-2">
            {Object.entries(layers).map(([key, val]) => (
              <label key={key} className="flex min-h-7 items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer hover:text-slate-900 dark:hover:text-white transition-colors">
                <input
                  type="checkbox"
                  checked={val}
                  onChange={() => setLayers(prev => ({ ...prev, [key]: !prev[key] }))}
                  className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500 focus:ring-0"
                />
                <span>{LAYER_LABELS[key] || key}</span>
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
