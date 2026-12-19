import { useCallback, useEffect, useState } from 'react';
import { Siren, MapPin, Users, Phone, CheckCircle2, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { useSocketEvent } from '../../hooks/useWebSocket';
import { GlassModal } from '../ui/GlassModal';
import { GlassButton } from '../ui/GlassButton';
import { GlassTextarea } from '../ui/GlassInput';

const VALLEY_CENTRE = { latitude: 30.7346, longitude: 79.0669 };

const STATUS_COPY = {
  active: { text: 'Sent — waiting for a responder', tone: 'var(--alert-warning-text)' },
  acknowledged: { text: 'A responder has your SOS and is on the way', tone: 'var(--alert-safe-text)' },
  resolved: { text: 'Closed by responders', tone: 'var(--text-secondary)' },
};

/** Ask the browser for a position, giving up after 8 s. */
function locate() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  });
}

/**
 * Floating SOS button. Sends the person's GPS position to responders and the command centre
 * (POST /sos → `sos:new`), then shows the live status of their latest SOS.
 */
export function SOSButton() {
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState(1);
  const [message, setMessage] = useState('');
  const [position, setPosition] = useState(null);
  const [locating, setLocating] = useState(false);
  const [sending, setSending] = useState(false);
  const [latest, setLatest] = useState(null);

  const loadMine = useCallback(async () => {
    try {
      const res = await api.get('/sos/mine');
      setLatest(res.data?.data?.[0] || null);
    } catch { /* not signed in or offline: nothing to show */ }
  }, []);

  useEffect(() => { loadMine(); }, [loadMine]);

  // Responders acknowledging / resolving update the status line live.
  useSocketEvent('sos:acknowledged', (e) => setLatest((l) => (l && l.id === e.id ? { ...l, status: 'acknowledged' } : l)));
  useSocketEvent('sos:resolved', (e) => setLatest((l) => (l && l.id === e.id ? { ...l, status: 'resolved' } : l)));

  const openSheet = async () => {
    setOpen(true);
    loadMine();
    setLocating(true);
    setPosition(await locate());
    setLocating(false);
  };

  const send = async () => {
    setSending(true);
    try {
      const where = position || VALLEY_CENTRE;
      const note = message.trim() || 'EMERGENCY — I need help';
      const res = await api.post('/sos', {
        latitude: where.latitude,
        longitude: where.longitude,
        people,
        urgency: 'critical',
        message: position ? note : `${note} (GPS unavailable — location approximate, call back)`,
      });
      setLatest(res.data.data);
      toast.success(res.data.message || 'SOS sent', { duration: 8000 });
      setMessage('');
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Could not send your SOS. Call 112 now.', { duration: 10000 });
    } finally {
      setSending(false);
    }
  };

  const open_ = latest && latest.status !== 'resolved';

  return (
    <>
      <button
        type="button"
        onClick={openSheet}
        aria-label="Send an SOS to rescue teams"
        className="fixed bottom-24 right-4 z-40 flex items-center gap-2 rounded-full px-5 py-3.5 text-sm font-extrabold uppercase tracking-wider text-white shadow-xl transition-transform hover:scale-105 active:scale-95 md:bottom-8 md:right-8"
        style={{ background: 'linear-gradient(135deg,#ef4444,#b91c1c)', boxShadow: '0 10px 30px -8px rgba(220,38,38,.7)' }}
      >
        <span className="relative flex h-3 w-3">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/70" />
          <span className="relative inline-flex h-3 w-3 rounded-full bg-white" />
        </span>
        SOS
      </button>

      <GlassModal isOpen={open} onClose={() => setOpen(false)} title="Send an SOS" size="md">
        <div className="flex flex-col gap-4">
          {open_ && (
            <div className="rounded-xl p-3 text-sm font-semibold" style={{ background: 'var(--bg-subtle)', color: STATUS_COPY[latest.status]?.tone }}>
              <div className="flex items-center gap-2">
                <CheckCircle2 size={16} /> {STATUS_COPY[latest.status]?.text || latest.status}
              </div>
              <div className="mt-1 text-xs font-normal" style={{ color: 'var(--text-secondary)' }}>
                {`Sent ${new Date(latest.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} · ${latest.people === 1 ? '1 person' : `${latest.people} people`}`}
              </div>
            </div>
          )}

          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            Your location goes straight to SDRF responders and the district control room. If you can, also call <a href="tel:112" className="font-bold underline">112</a>.
          </p>

          <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--text-primary)' }}>
            <MapPin size={16} className="text-red-500" />
            {locating ? (
              <span className="flex items-center gap-1.5"><Loader2 size={14} className="animate-spin" /> Finding your location…</span>
            ) : position ? (
              <span>{position.latitude.toFixed(4)}, {position.longitude.toFixed(4)}{position.accuracy ? ` (±${Math.round(position.accuracy)} m)` : ''}</span>
            ) : (
              <span style={{ color: 'var(--alert-warning-text)' }}>Location unavailable — allow location access, or describe where you are below.</span>
            )}
          </div>

          <div>
            <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
              <Users size={14} /> People with you
            </div>
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 5, 10, 20].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPeople(n)}
                  className="rounded-lg px-3 py-1.5 text-sm font-bold transition-colors"
                  style={people === n
                    ? { background: '#dc2626', color: '#fff' }
                    : { background: 'var(--bg-subtle)', color: 'var(--text-primary)' }}
                >
                  {n === 20 ? '20+' : n}
                </button>
              ))}
            </div>
          </div>

          <GlassTextarea
            label="What is happening? (optional)"
            rows={2}
            maxLength={280}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="e.g. Trapped on the roof, water rising, one person injured"
          />

          <GlassButton variant="danger" size="lg" onClick={send} disabled={sending || locating} className="w-full justify-center">
            <Siren size={18} /> {sending ? 'Sending…' : open_ ? 'Send another SOS' : 'Send SOS now'}
          </GlassButton>

          <a href="tel:112" className="flex items-center justify-center gap-2 text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>
            <Phone size={14} /> Or call 112 (emergency) · 1070 (state disaster control)
          </a>
        </div>
      </GlassModal>
    </>
  );
}
