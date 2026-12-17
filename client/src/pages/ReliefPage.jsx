import { useCallback, useEffect, useState } from 'react';
import { Tent, BedDouble, Droplets, Wheat, Cross, Phone, Navigation, HandHeart, Pencil, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { useSocketEvent } from '../hooks/useWebSocket';
import { GlassCard } from '../components/ui/GlassCard';
import { GlassButton } from '../components/ui/GlassButton';
import { GlassBadge } from '../components/ui/GlassBadge';
import { GlassModal } from '../components/ui/GlassModal';
import { GlassInput, GlassSelect } from '../components/ui/GlassInput';
import { apiError } from '../utils/format';

const FIELD = ['responder', 'department_op', 'government', 'admin'];
const EDITORS = ['government', 'admin'];
const SKILLS = [
  ['first_aid', 'First aid'], ['search_rescue', 'Search & rescue'], ['driving', 'Driving'],
  ['cooking', 'Cooking / food'], ['medical', 'Doctor / nurse'], ['translation', 'Languages'], ['logistics', 'Logistics'],
];

const STATUS_BADGE = {
  activated: ['safe', 'Open'],
  available: ['info', 'Standby'],
  at_capacity: ['critical', 'Full'],
};

const directions = (c) => `https://www.openstreetmap.org/directions?to=${c.latitude}%2C${c.longitude}`;

function Bar({ pct }) {
  const color = pct >= 95 ? '#dc2626' : pct >= 80 ? '#ea580c' : '#16a34a';
  return (
    <div className="h-2 w-full overflow-hidden rounded-full" style={{ background: 'var(--bg-subtle)' }}>
      <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, background: color }} />
    </div>
  );
}

function Supply({ icon: Icon, label, value, short }) {
  return (
    <div className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs" style={{ background: short ? 'var(--alert-critical-bg)' : 'var(--bg-subtle)', color: short ? 'var(--alert-critical-text)' : 'var(--text-primary)' }}>
      <Icon size={14} className="shrink-0" />
      <span className="truncate"><span className="font-bold">{value}</span> {label}</span>
    </div>
  );
}

/** Volunteer sign-up, prefilled with the user's own registration when one exists. */
function VolunteerCard({ user }) {
  const [mine, setMine] = useState(null);
  const [form, setForm] = useState({ name: user?.name || '', phone: user?.phone || '', skills: [], availability: 'immediate', vehicle: 'no' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get('/volunteers/me').then((r) => {
      const v = r.data.data;
      if (v) {
        setMine(v);
        setForm({ name: v.name, phone: v.phone || '', skills: v.skills || [], availability: v.availability, vehicle: v.vehicle });
      }
    }).catch(() => {});
  }, []);

  const toggle = (k) => setForm((f) => ({ ...f, skills: f.skills.includes(k) ? f.skills.filter((s) => s !== k) : [...f.skills, k] }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.skills.length) return toast.error('Pick at least one way you can help');
    setSaving(true);
    const pos = await new Promise((resolve) => {
      if (!navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition((p) => resolve(p.coords), () => resolve(null), { timeout: 6000 });
    });
    try {
      const res = await api.post('/volunteers', {
        name: form.name.trim(),
        ...(form.phone.trim() && { phone: form.phone.trim() }),
        skills: form.skills,
        availability: form.availability,
        vehicle: form.vehicle,
        latitude: pos?.latitude ?? 30.5226,
        longitude: pos?.longitude ?? 79.0789,
      });
      setMine(res.data.data);
      toast.success(res.data.message);
    } catch (err) {
      toast.error(apiError(err, 'Could not register you'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <GlassCard padding="p-5">
      <h2 className="flex items-center gap-2 text-lg font-bold" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-heading)' }}>
        <HandHeart size={20} /> {mine ? 'You are a volunteer' : 'Volunteer'}
      </h2>
      <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
        {mine
          ? mine.status === 'deployed' ? 'You have been deployed — check your notifications for the task.' : 'You are on the roster. Responders will contact you when they need you.'
          : 'Join the local volunteer network. Responders see your skills and can call you in.'}
      </p>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <GlassInput label="Name" required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <GlassInput label="Phone" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </div>
        <div>
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>I can help with</div>
          <div className="flex flex-wrap gap-2">
            {SKILLS.map(([k, label]) => (
              <button key={k} type="button" onClick={() => toggle(k)} className="rounded-full px-3 py-1.5 text-xs font-semibold transition-colors"
                style={form.skills.includes(k) ? { background: 'var(--accent-primary, #2563eb)', color: '#fff' } : { background: 'var(--bg-subtle)', color: 'var(--text-primary)' }}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <GlassSelect label="Available" value={form.availability} onChange={(e) => setForm({ ...form, availability: e.target.value })}>
            <option value="immediate">Right now</option>
            <option value="2h">Within 2 hours</option>
            <option value="24h">Within a day</option>
          </GlassSelect>
          <GlassSelect label="Vehicle" value={form.vehicle} onChange={(e) => setForm({ ...form, vehicle: e.target.value })}>
            <option value="no">No vehicle</option>
            <option value="yes">I have a vehicle</option>
          </GlassSelect>
        </div>
        <GlassButton type="submit" disabled={saving} className="justify-center">{saving ? 'Saving…' : mine ? 'Update my details' : 'Sign me up'}</GlassButton>
      </form>
    </GlassCard>
  );
}

/**
 * Relief camps — capacity and supplies for every camp. Field staff see the full logistics
 * (food days, water, medical kits, shortages); government can update headcount and stock.
 */
export function ReliefPage() {
  const { user } = useAuth();
  const isField = FIELD.includes(user?.role);
  const canEdit = EDITORS.includes(user?.role);
  const [camps, setCamps] = useState([]);
  const [totals, setTotals] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (isField) {
        const res = await api.get('/government/camps');
        setCamps(res.data.data || []);
        setTotals(res.data.totals || null);
      } else {
        const res = await api.get('/emergency/safe-zones');
        setCamps(res.data.data || []);
      }
    } catch (err) {
      toast.error(apiError(err, 'Could not load relief camps'));
    } finally {
      setLoading(false);
    }
  }, [isField]);

  useEffect(() => { load(); }, [load]);
  useSocketEvent('camp:updated', (c) => setCamps((prev) => prev.map((x) => (x.id === c.id ? { ...x, ...c } : x))));

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    const num = (v) => (v === '' || v == null ? null : Number(v));
    try {
      const res = await api.put(`/government/camps/${editing.id}`, {
        occupancy: Number(editing.occupancy) || 0,
        capacity: Number(editing.capacity) || 1,
        foodDays: num(editing.foodDays),
        waterLitres: num(editing.waterLitres),
        medicalKits: num(editing.medicalKits),
        blankets: num(editing.blankets),
      });
      setCamps((prev) => prev.map((x) => (x.id === editing.id ? res.data.data : x)));
      toast.success(`${editing.name} updated`);
      setEditing(null);
      load();
    } catch (err) {
      toast.error(apiError(err, 'Could not save the camp'));
    } finally {
      setSaving(false);
    }
  };

  const open = camps.filter((c) => c.status !== 'at_capacity');
  const totalBeds = camps.reduce((n, c) => n + Math.max(0, c.capacity - (c.occupancy || 0)), 0);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-heading)' }}>Relief camps</h1>
        <p className="mt-1 max-w-2xl text-sm" style={{ color: 'var(--text-secondary)' }}>
          Where to go, how many beds are free and what each camp has. {isField ? 'Shortages are flagged when food or water drops under two days.' : 'Head to the nearest open camp if you are told to evacuate.'}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <GlassCard padding="p-4"><div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>Camps with space</div><div className="mt-1 text-2xl font-extrabold" style={{ color: 'var(--text-primary)' }}>{open.length}/{camps.length}</div></GlassCard>
        <GlassCard padding="p-4"><div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>Beds free</div><div className="mt-1 text-2xl font-extrabold text-green-600">{totalBeds.toLocaleString('en-IN')}</div></GlassCard>
        {totals && <GlassCard padding="p-4"><div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>Sheltering</div><div className="mt-1 text-2xl font-extrabold" style={{ color: 'var(--text-primary)' }}>{totals.occupancy.toLocaleString('en-IN')}</div></GlassCard>}
        {totals && <GlassCard padding="p-4"><div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>Camps short of supplies</div><div className="mt-1 text-2xl font-extrabold" style={{ color: totals.campsWithShortages ? '#dc2626' : '#16a34a' }}>{totals.campsWithShortages}</div></GlassCard>}
      </div>

      <div className={`grid grid-cols-1 gap-6 ${user?.role === 'citizen' ? 'xl:grid-cols-[1fr_380px]' : ''}`}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {camps.length === 0 && (
            <GlassCard className="py-12 text-center md:col-span-2"><p style={{ color: 'var(--text-secondary)' }}>{loading ? 'Loading camps…' : 'No relief camps are registered.'}</p></GlassCard>
          )}
          {camps.map((c) => {
            const occ = c.occupancy || 0;
            const pct = c.logistics?.occupancyPct ?? (c.capacity ? Math.round((occ / c.capacity) * 100) : 0);
            const short = c.logistics?.shortages || [];
            const [level, label] = STATUS_BADGE[c.status] || ['info', c.status];
            return (
              <GlassCard key={c.id} padding="p-5" className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <Tent size={20} className="mt-0.5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
                    <div>
                      <div className="font-bold" style={{ color: 'var(--text-primary)' }}>{c.name}</div>
                      {c.address && <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>{c.address}</div>}
                    </div>
                  </div>
                  <GlassBadge level={level} label={label} />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-xs" style={{ color: 'var(--text-secondary)' }}>
                    <span className="flex items-center gap-1"><BedDouble size={13} /> {Math.max(0, c.capacity - occ)} beds free</span>
                    <span>{occ}/{c.capacity}</span>
                  </div>
                  <Bar pct={pct} />
                </div>
                {isField ? (
                  <div className="grid grid-cols-2 gap-2">
                    <Supply icon={Wheat} label="days of food" value={c.foodDays ?? '—'} short={short.includes('food')} />
                    <Supply icon={Droplets} label="days of water" value={c.logistics?.waterDays ?? '—'} short={short.includes('water')} />
                    <Supply icon={Cross} label="medical kits" value={c.medicalKits ?? '—'} short={short.includes('medical')} />
                    <Supply icon={BedDouble} label="blankets" value={c.blankets ?? '—'} short={short.includes('blankets')} />
                  </div>
                ) : (c.amenities?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {c.amenities.map((a) => <span key={a} className="rounded-full px-2 py-0.5 text-xs capitalize" style={{ background: 'var(--bg-subtle)', color: 'var(--text-primary)' }}>{a.replace(/_/g, ' ')}</span>)}
                  </div>
                ))}
                {short.length > 0 && (
                  <p className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--alert-critical-text)' }}><AlertTriangle size={13} /> Running low: {short.join(', ')}</p>
                )}
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                  <a href={directions(c)} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold" style={{ background: 'var(--bg-subtle)', color: 'var(--text-primary)' }}><Navigation size={13} /> Directions</a>
                  {c.contact && <a href={`tel:${c.contact}`} className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold" style={{ background: 'var(--bg-subtle)', color: 'var(--text-primary)' }}><Phone size={13} /> {c.contact}</a>}
                  {canEdit && <GlassButton size="sm" variant="ghost" onClick={() => setEditing({ ...c })}><Pencil size={13} /> Update supplies</GlassButton>}
                </div>
              </GlassCard>
            );
          })}
        </div>
        {user?.role === 'citizen' && <div><VolunteerCard user={user} /></div>}
      </div>

      <GlassModal isOpen={!!editing} onClose={() => setEditing(null)} title={editing ? `Update ${editing.name}` : ''} size="md">
        {editing && (
          <form onSubmit={save} className="grid grid-cols-2 gap-3">
            <GlassInput label="People sheltering" type="number" min={0} value={editing.occupancy ?? 0} onChange={(e) => setEditing({ ...editing, occupancy: e.target.value })} />
            <GlassInput label="Capacity" type="number" min={1} value={editing.capacity} onChange={(e) => setEditing({ ...editing, capacity: e.target.value })} />
            <GlassInput label="Food (days)" type="number" min={0} value={editing.foodDays ?? ''} onChange={(e) => setEditing({ ...editing, foodDays: e.target.value })} />
            <GlassInput label="Water (litres)" type="number" min={0} value={editing.waterLitres ?? ''} onChange={(e) => setEditing({ ...editing, waterLitres: e.target.value })} />
            <GlassInput label="Medical kits" type="number" min={0} value={editing.medicalKits ?? ''} onChange={(e) => setEditing({ ...editing, medicalKits: e.target.value })} />
            <GlassInput label="Blankets" type="number" min={0} value={editing.blankets ?? ''} onChange={(e) => setEditing({ ...editing, blankets: e.target.value })} />
            <GlassButton type="submit" disabled={saving} className="col-span-2 justify-center">{saving ? 'Saving…' : 'Save'}</GlassButton>
          </form>
        )}
      </GlassModal>
    </div>
  );
}
