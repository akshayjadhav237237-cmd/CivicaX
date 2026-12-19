import { useCallback, useEffect, useState } from 'react';
import { Siren, Construction, Users, CheckCircle2, Navigation, Plus, RefreshCw, Phone } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { useSocketEvent } from '../hooks/useWebSocket';
import { useAuth } from '../hooks/useAuth';
import { GlassCard } from '../components/ui/GlassCard';
import { GlassButton } from '../components/ui/GlassButton';
import { GlassBadge } from '../components/ui/GlassBadge';
import { GlassModal } from '../components/ui/GlassModal';
import { GlassInput, GlassSelect } from '../components/ui/GlassInput';
import { timeAgo, apiError } from '../utils/format';

const mapLink = (lat, lng) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`;

const BLANK_CLOSURE = { roadName: '', blockageType: 'landslide', severity: 'full', reason: '', alternativeRoute: '', latitude: '', longitude: '' };

function Section({ icon: Icon, title, count, action, children }) {
  return (
    <GlassCard padding="p-5" className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-heading)' }}>
          <Icon size={20} /> {title}
          {count != null && <span className="rounded-full px-2 py-0.5 text-xs" style={{ background: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}>{count}</span>}
        </h2>
        {action}
      </div>
      {children}
    </GlassCard>
  );
}

const Empty = ({ children }) => <p className="py-6 text-center text-sm" style={{ color: 'var(--text-secondary)' }}>{children}</p>;

/**
 * Field operations — the responder's console: live SOS queue, road closures and the volunteer roster.
 */
export function FieldOpsPage() {
  const { user } = useAuth();
  const [sos, setSos] = useState([]);
  const [closures, setClosures] = useState([]);
  const [volunteers, setVolunteers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [closureOpen, setClosureOpen] = useState(false);
  const [closure, setClosure] = useState(BLANK_CLOSURE);

  const load = useCallback(async () => {
    setLoading(true);
    const [s, r, v] = await Promise.allSettled([api.get('/sos/active'), api.get('/roads'), api.get('/volunteers')]);
    if (s.status === 'fulfilled') setSos(s.value.data.data || []); else toast.error(apiError(s.reason, 'Could not load SOS signals'));
    if (r.status === 'fulfilled') setClosures(r.value.data.data || []);
    if (v.status === 'fulfilled') setVolunteers(v.value.data.data || []);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  useSocketEvent('sos:new', (e) => setSos((prev) => [e, ...prev.filter((x) => x.id !== e.id)]));
  useSocketEvent('sos:acknowledged', (e) => setSos((prev) => prev.map((x) => (x.id === e.id ? { ...x, status: 'acknowledged' } : x))));
  useSocketEvent('sos:resolved', (e) => setSos((prev) => prev.filter((x) => x.id !== e.id)));
  useSocketEvent('road:blockage', (c) => setClosures((prev) => [c, ...prev.filter((x) => x.id !== c.id)]));
  useSocketEvent('road:cleared', (c) => setClosures((prev) => prev.filter((x) => x.id !== c.id)));
  useSocketEvent('volunteer:new', (v) => setVolunteers((prev) => [v, ...prev.filter((x) => x.id !== v.id)]));

  const act = async (key, fn, ok) => {
    setBusy(key);
    try {
      await fn();
      if (ok) toast.success(ok);
    } catch (err) {
      toast.error(apiError(err, 'That did not work — try again'));
    } finally {
      setBusy(null);
    }
  };

  const setSosStatus = (s, action) => act(`sos-${s.id}`, async () => {
    await api.put(`/sos/${s.id}/${action}`);
    setSos((prev) => (action === 'resolve' ? prev.filter((x) => x.id !== s.id) : prev.map((x) => (x.id === s.id ? { ...x, status: 'acknowledged' } : x))));
  }, action === 'resolve' ? 'SOS closed — the sender has been told' : 'Acknowledged — the sender knows help is coming');

  const clearRoad = (c) => act(`road-${c.id}`, async () => {
    await api.put(`/roads/closures/${c.id}/clear`);
    setClosures((prev) => prev.filter((x) => x.id !== c.id));
  }, `${c.roadName} marked open`);

  const deploy = (v) => act(`vol-${v.id}`, async () => {
    const status = v.status === 'deployed' ? 'available' : 'deployed';
    const res = await api.put(`/volunteers/${v.id}/status`, { status });
    setVolunteers((prev) => prev.map((x) => (x.id === v.id ? res.data.data : x)));
  }, v.status === 'deployed' ? `${v.name} stood down` : `${v.name} deployed`);

  const useMyLocation = () => {
    if (!navigator.geolocation) return toast.error('Location is not available in this browser');
    navigator.geolocation.getCurrentPosition(
      (p) => setClosure((c) => ({ ...c, latitude: p.coords.latitude.toFixed(5), longitude: p.coords.longitude.toFixed(5) })),
      () => toast.error('Could not read your location'),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const submitClosure = (e) => {
    e.preventDefault();
    const lat = parseFloat(closure.latitude);
    const lng = parseFloat(closure.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return toast.error('Add the blockage location (use “My location”)');
    act('closure', async () => {
      const res = await api.post('/roads/closures', {
        roadName: closure.roadName,
        blockageType: closure.blockageType,
        severity: closure.severity,
        latitude: lat,
        longitude: lng,
        ...(closure.reason.trim() && { reason: closure.reason.trim() }),
        ...(closure.alternativeRoute.trim() && { alternativeRoute: closure.alternativeRoute.trim() }),
      });
      setClosures((prev) => [res.data.data, ...prev.filter((x) => x.id !== res.data.data.id)]);
      setClosure(BLANK_CLOSURE);
      setClosureOpen(false);
    }, 'Closure logged — everyone has been alerted');
  };

  const peopleWaiting = sos.reduce((n, s) => n + (s.people || 1), 0);
  const available = volunteers.filter((v) => v.status !== 'deployed').length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-heading)' }}>Field operations</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Live SOS queue, road closures and volunteers{user?.name ? ` · signed in as ${user.name}` : ''}. Updates arrive in real time.
          </p>
        </div>
        <GlassButton variant="ghost" size="sm" onClick={load}><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh</GlassButton>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ['Open SOS', sos.length, '#dc2626'],
          ['People waiting', peopleWaiting, '#ea580c'],
          ['Roads closed', closures.length, '#ca8a04'],
          ['Volunteers free', `${available}/${volunteers.length}`, '#16a34a'],
        ].map(([label, value, color]) => (
          <GlassCard key={label} padding="p-4">
            <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>{label}</div>
            <div className="mt-1 text-2xl font-extrabold" style={{ color }}>{value}</div>
          </GlassCard>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Section icon={Siren} title="SOS queue" count={sos.length}>
          {sos.length === 0 ? <Empty>{loading ? 'Loading…' : 'No open SOS signals.'}</Empty> : (
            <ul className="flex flex-col gap-3">
              {sos.map((s) => (
                <li key={s.id} className="rounded-xl border p-4" style={{ borderColor: s.status === 'active' ? 'var(--alert-critical-border)' : 'var(--bg-card-border)', background: s.status === 'active' ? 'var(--alert-critical-bg)' : 'var(--bg-subtle)' }}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 font-bold" style={{ color: 'var(--text-primary)' }}>
                        {s.name || 'Citizen'} · {(s.people || 1) === 1 ? '1 person' : `${s.people} people`}
                        <GlassBadge level={s.status === 'active' ? 'critical' : 'watch'} label={s.status === 'active' ? 'New' : 'Responding'} />
                      </div>
                      <p className="mt-1 text-sm" style={{ color: 'var(--text-primary)' }}>{s.message}</p>
                      <div className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {timeAgo(s.createdAt)} · {Number(s.latitude).toFixed(4)}, {Number(s.longitude).toFixed(4)}
                      </div>
                      {/* Big enough to hit with a wet thumb in the field */}
                      <div className="mt-2 flex flex-wrap gap-2">
                        <a href={mapLink(s.latitude, s.longitude)} target="_blank" rel="noreferrer"
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold"
                          style={{ borderColor: 'var(--bg-card-border)', color: 'var(--text-primary)' }}>
                          <Navigation size={14} /> Navigate
                        </a>
                        {s.phone && (
                          <a href={`tel:${s.phone}`} aria-label={`Call ${s.phone}`}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold"
                            style={{ borderColor: 'var(--bg-card-border)', color: 'var(--text-primary)' }}>
                            <Phone size={14} /> Call {s.phone}
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      {s.status === 'active' && <GlassButton size="sm" disabled={busy === `sos-${s.id}`} onClick={() => setSosStatus(s, 'acknowledge')}>On my way</GlassButton>}
                      <GlassButton size="sm" variant="secondary" disabled={busy === `sos-${s.id}`} onClick={() => setSosStatus(s, 'resolve')}><CheckCircle2 size={14} /> Resolved</GlassButton>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section icon={Construction} title="Road closures" count={closures.length} action={<GlassButton size="sm" onClick={() => setClosureOpen(true)}><Plus size={14} /> Log closure</GlassButton>}>
          {closures.length === 0 ? <Empty>{loading ? 'Loading…' : 'All monitored roads are open.'}</Empty> : (
            <ul className="flex flex-col gap-3">
              {closures.map((c) => (
                <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl p-4" style={{ background: 'var(--bg-subtle)' }}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 font-bold" style={{ color: 'var(--text-primary)' }}>
                      {c.roadName}
                      <GlassBadge level={c.severity === 'full' ? 'critical' : 'warning'} label={c.severity === 'full' ? 'Closed' : 'Partly blocked'} />
                    </div>
                    <p className="mt-1 text-sm capitalize" style={{ color: 'var(--text-secondary)' }}>{c.reason || c.blockageType.replace('_', ' ')}</p>
                    {c.alternativeRoute && <p className="mt-1 text-sm" style={{ color: 'var(--text-primary)' }}>Detour: {c.alternativeRoute}</p>}
                    <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>Logged {timeAgo(c.createdAt)}</p>
                  </div>
                  <GlassButton size="sm" variant="secondary" disabled={busy === `road-${c.id}`} onClick={() => clearRoad(c)}>Mark open</GlassButton>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section icon={Users} title="Volunteers" count={volunteers.length}>
        {volunteers.length === 0 ? <Empty>{loading ? 'Loading…' : 'No volunteers registered yet.'}</Empty> : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {volunteers.map((v) => (
              <div key={v.id} className="flex items-start justify-between gap-3 rounded-xl p-4" style={{ background: 'var(--bg-subtle)' }}>
                <div className="min-w-0">
                  <div className="font-bold" style={{ color: 'var(--text-primary)' }}>{v.name}</div>
                  <div className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {(v.skills || []).map((s) => s.replace(/_/g, ' ')).join(', ')} · {v.availability === 'immediate' ? 'available now' : `within ${v.availability}`}{v.vehicle === 'yes' ? ' · has vehicle' : ''}
                  </div>
                  {v.phone && <a href={`tel:${v.phone}`} className="mt-1 inline-flex min-h-9 items-center gap-1 text-xs font-semibold underline" style={{ color: 'var(--text-primary)' }}><Phone size={12} /> {v.phone}</a>}
                </div>
                <GlassButton size="sm" variant={v.status === 'deployed' ? 'secondary' : 'primary'} disabled={busy === `vol-${v.id}`} onClick={() => deploy(v)}>
                  {v.status === 'deployed' ? 'Stand down' : 'Deploy'}
                </GlassButton>
              </div>
            ))}
          </div>
        )}
      </Section>

      <GlassModal isOpen={closureOpen} onClose={() => setClosureOpen(false)} title="Log a road closure" size="md">
        <form onSubmit={submitClosure} className="flex flex-col gap-4">
          <GlassInput label="Road / stretch" required minLength={3} value={closure.roadName} onChange={(e) => setClosure({ ...closure, roadName: e.target.value })} placeholder="e.g. NH-107 Sonprayag – Gaurikund, km 4" />
          <div className="grid grid-cols-2 gap-3">
            <GlassSelect label="Cause" value={closure.blockageType} onChange={(e) => setClosure({ ...closure, blockageType: e.target.value })}>
              <option value="landslide">Landslide / debris</option>
              <option value="flood">Flooding</option>
              <option value="bridge_damage">Bridge damage</option>
              <option value="accident">Accident</option>
              <option value="other">Other</option>
            </GlassSelect>
            <GlassSelect label="Severity" value={closure.severity} onChange={(e) => setClosure({ ...closure, severity: e.target.value })}>
              <option value="full">Fully closed</option>
              <option value="partial">One lane / partly blocked</option>
            </GlassSelect>
          </div>
          <GlassInput label="What happened (optional)" value={closure.reason} onChange={(e) => setClosure({ ...closure, reason: e.target.value })} placeholder="Boulders across both lanes" />
          <GlassInput label="Detour (optional)" value={closure.alternativeRoute} onChange={(e) => setClosure({ ...closure, alternativeRoute: e.target.value })} placeholder="Via Triyuginarayan link road" />
          <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
            <GlassInput label="Latitude" inputMode="decimal" value={closure.latitude} onChange={(e) => setClosure({ ...closure, latitude: e.target.value })} placeholder="30.63" />
            <GlassInput label="Longitude" inputMode="decimal" value={closure.longitude} onChange={(e) => setClosure({ ...closure, longitude: e.target.value })} placeholder="78.99" />
            <GlassButton variant="ghost" size="sm" onClick={useMyLocation}><Navigation size={14} /> My location</GlassButton>
          </div>
          <GlassButton type="submit" disabled={busy === 'closure'} className="justify-center">{busy === 'closure' ? 'Saving…' : 'Log closure and alert everyone'}</GlassButton>
        </form>
      </GlassModal>
    </div>
  );
}
