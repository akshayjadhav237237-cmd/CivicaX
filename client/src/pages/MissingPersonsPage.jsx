import { useCallback, useEffect, useState } from 'react';
import { Search, UserPlus, UserCheck, MapPin, Phone, HeartHandshake } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { useSocketEvent } from '../hooks/useWebSocket';
import { GlassCard } from '../components/ui/GlassCard';
import { GlassButton } from '../components/ui/GlassButton';
import { GlassBadge } from '../components/ui/GlassBadge';
import { GlassModal } from '../components/ui/GlassModal';
import { GlassInput, GlassSelect, GlassTextarea } from '../components/ui/GlassInput';
import { timeAgo, apiError } from '../utils/format';

const STAFF = ['responder', 'government', 'admin'];
const BLANK = { name: '', age: '', gender: 'male', description: '', reporterContact: '', reporterRelationship: '', lastSeen: '', latitude: 30.7346, longitude: 79.0669 };

// Where people are usually last seen on the yatra route; fills the coordinates for the report.
const PLACES = [
  ['Kedarnath temple area', 30.7352, 79.0669],
  ['Rambara', 30.6965, 79.0408],
  ['Linchauli', 30.7186, 79.0503],
  ['Gaurikund', 30.6523, 79.0255],
  ['Sonprayag', 30.6316, 78.9993],
  ['Guptkashi', 30.5226, 79.0789],
];

/**
 * Missing persons registry — search, report, and (staff) mark found. Marking someone found sends
 * the family who reported them a reunification alert.
 */
export function MissingPersonsPage() {
  const { user } = useAuth();
  const isStaff = STAFF.includes(user?.role);
  const [list, setList] = useState([]);
  const [summary, setSummary] = useState({ active: 0, found: 0 });
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('active');
  const [loading, setLoading] = useState(true);
  const [reportOpen, setReportOpen] = useState(false);
  const [form, setForm] = useState(BLANK);
  const [saving, setSaving] = useState(false);
  const [foundFor, setFoundFor] = useState(null);
  const [foundNote, setFoundNote] = useState('');

  const load = useCallback(async (q, st) => {
    setLoading(true);
    try {
      const res = await api.get('/missing', { params: { q: q || undefined, status: st === 'all' ? undefined : st } });
      setList(res.data.data || []);
      if (res.data.summary) setSummary(res.data.summary);
    } catch (err) {
      toast.error(apiError(err, 'Could not search the registry'));
    } finally {
      setLoading(false);
    }
  }, []);

  // Debounced search as you type.
  useEffect(() => {
    const t = setTimeout(() => load(query, status), 300);
    return () => clearTimeout(t);
  }, [query, status, load]);

  useSocketEvent('missing:new', (p) => {
    setSummary((s) => ({ ...s, active: s.active + 1 }));
    if (status !== 'found') setList((prev) => [p, ...prev.filter((x) => x.id !== p.id)]);
  });
  useSocketEvent('missing:status-update', (e) => {
    setList((prev) => prev.map((x) => (x.id === e.id ? { ...x, status: e.status, foundNote: e.foundNote } : x)));
  });

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const place = PLACES.find((p) => p[0] === form.lastSeen);
      const res = await api.post('/missing', {
        name: form.name.trim(),
        age: Number(form.age),
        gender: form.gender,
        description: [form.lastSeen && `Last seen near ${form.lastSeen}.`, form.description.trim()].filter(Boolean).join(' '),
        reporterContact: form.reporterContact.trim(),
        reporterRelationship: form.reporterRelationship.trim(),
        lastKnownLat: place ? place[1] : form.latitude,
        lastKnownLng: place ? place[2] : form.longitude,
      });
      toast.success(res.data.message || 'Report registered');
      setList((prev) => [res.data.data, ...prev.filter((x) => x.id !== res.data.data.id)]);
      setReportOpen(false);
      setForm(BLANK);
    } catch (err) {
      toast.error(apiError(err, 'Could not register the report'));
    } finally {
      setSaving(false);
    }
  };

  const markFound = async () => {
    setSaving(true);
    try {
      const res = await api.put(`/missing/${foundFor.id}/status`, { status: 'found', note: foundNote.trim() || undefined });
      setList((prev) => prev.map((x) => (x.id === foundFor.id ? res.data.data : x)));
      setSummary((s) => ({ active: Math.max(0, s.active - 1), found: s.found + 1 }));
      toast.success(res.data.message || 'Marked found');
      setFoundFor(null);
      setFoundNote('');
    } catch (err) {
      toast.error(apiError(err, 'Could not update the record'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-heading)' }}>Missing persons</h1>
          <p className="mt-1 max-w-2xl text-sm" style={{ color: 'var(--text-secondary)' }}>
            Search the registry or report someone you cannot reach. When a responder finds them, the family who reported is alerted straight away.
          </p>
        </div>
        <GlassButton onClick={() => setReportOpen(true)}><UserPlus size={16} /> Report a missing person</GlassButton>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <GlassCard padding="p-4"><div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>Still missing</div><div className="mt-1 text-2xl font-extrabold text-red-600">{summary.active}</div></GlassCard>
        <GlassCard padding="p-4"><div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>Reunited</div><div className="mt-1 text-2xl font-extrabold text-green-600">{summary.found}</div></GlassCard>
      </div>

      <GlassCard padding="p-4" className="flex flex-col gap-3 sm:flex-row">
        <GlassInput className="flex-1" icon={Search} aria-label="Search by name or description" placeholder="Search by name, clothing, place…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <GlassSelect aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="sm:w-48">
          <option value="active">Still missing</option>
          <option value="found">Found</option>
          <option value="all">Everyone</option>
        </GlassSelect>
      </GlassCard>

      {list.length === 0 ? (
        <GlassCard className="py-14 text-center">
          <HeartHandshake size={40} className="mx-auto mb-3 opacity-50" style={{ color: 'var(--text-secondary)' }} />
          <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>{loading ? 'Searching…' : query ? 'Nobody in the registry matches that search.' : 'No one is listed here.'}</p>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((p) => (
            <GlassCard key={p.id} padding="p-5" className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>{p.name}</div>
                  <div className="text-sm capitalize" style={{ color: 'var(--text-secondary)' }}>{p.age} yrs · {p.gender}</div>
                </div>
                <GlassBadge level={p.status === 'found' ? 'safe' : 'critical'} label={p.status === 'found' ? 'Found' : 'Missing'} />
              </div>
              <p className="text-sm" style={{ color: 'var(--text-primary)' }}>{p.description}</p>
              {p.status === 'found' && p.foundNote && (
                <p className="rounded-lg p-2 text-sm" style={{ background: 'var(--alert-safe-bg)', color: 'var(--alert-safe-text)' }}>{p.foundNote}</p>
              )}
              <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                <span className="flex items-center gap-1"><MapPin size={12} /> {Number(p.lastKnownLat).toFixed(3)}, {Number(p.lastKnownLng).toFixed(3)}</span>
                <span>{`Reported ${timeAgo(p.createdAt)} by ${p.reporterRelationship}`}</span>
                <span className="flex items-center gap-1"><Phone size={12} /> {p.reporterContact}</span>
                {p.isMine && <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>Your report</span>}
              </div>
              {isStaff && p.status !== 'found' && (
                <GlassButton size="sm" variant="secondary" onClick={() => setFoundFor(p)} className="justify-center"><UserCheck size={14} /> Mark found</GlassButton>
              )}
            </GlassCard>
          ))}
        </div>
      )}

      <GlassModal isOpen={reportOpen} onClose={() => setReportOpen(false)} title="Report a missing person" size="lg">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr_1fr]">
            <GlassInput label="Full name" required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <GlassInput label="Age" type="number" required min={0} max={120} value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} />
            <GlassSelect label="Gender" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </GlassSelect>
          </div>
          <GlassSelect label="Last seen near" value={form.lastSeen} onChange={(e) => setForm({ ...form, lastSeen: e.target.value })}>
            <option value="">Somewhere else / not sure</option>
            {PLACES.map(([name]) => <option key={name} value={name}>{name}</option>)}
          </GlassSelect>
          <GlassTextarea label="Description" required minLength={10} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Clothing, height, anything distinctive, when and where you last heard from them" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <GlassInput label="Your phone number" required type="tel" minLength={5} value={form.reporterContact} onChange={(e) => setForm({ ...form, reporterContact: e.target.value })} />
            <GlassInput label="Your relationship" required minLength={2} value={form.reporterRelationship} onChange={(e) => setForm({ ...form, reporterRelationship: e.target.value })} placeholder="Son, wife, friend…" />
          </div>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Your number is only shown to responders; the public registry shows its last four digits.</p>
          <GlassButton type="submit" disabled={saving} className="justify-center">{saving ? 'Registering…' : 'Register and alert responders'}</GlassButton>
        </form>
      </GlassModal>

      <GlassModal isOpen={!!foundFor} onClose={() => setFoundFor(null)} title={foundFor ? `Mark ${foundFor.name} as found` : ''} size="md">
        <div className="flex flex-col gap-4">
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>The family who reported them is notified immediately. Tell them where to go.</p>
          <GlassTextarea label="Where are they now?" rows={2} value={foundNote} onChange={(e) => setFoundNote(e.target.value)} placeholder="Safe at Gaurikund relief camp, medical tent 2" />
          <GlassButton onClick={markFound} disabled={saving} className="justify-center">{saving ? 'Saving…' : 'Confirm found and notify family'}</GlassButton>
        </div>
      </GlassModal>
    </div>
  );
}
