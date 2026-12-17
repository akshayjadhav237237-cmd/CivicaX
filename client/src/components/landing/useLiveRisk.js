import { useEffect, useState } from 'react';
import api from '../../services/api';

/**
 * Latest basin assessment from the live pipeline (public endpoint).
 * Returns null while loading or when the API is unreachable — the UI then says so
 * instead of showing invented numbers.
 */
export function useLiveRisk(pollMs = 60000) {
  const [state, setState] = useState({ data: null, status: 'loading' });

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await api.get('/emergency/flood-risk', { timeout: 12000 });
        if (alive) setState({ data: res.data?.data || null, status: 'ok' });
      } catch {
        if (alive) setState((s) => ({ data: s.data, status: s.data ? 'stale' : 'offline' }));
      }
    };
    load();
    const t = setInterval(load, pollMs);
    return () => { alive = false; clearInterval(t); };
  }, [pollMs]);

  return state;
}

export function timeAgo(iso) {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
