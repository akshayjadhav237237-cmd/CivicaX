import { create } from 'zustand';
import api from '../services/api';

/**
 * Live basin risk — the single source of truth for flood status in the app.
 * Filled from GET /emergency/flood-risk and kept fresh by the `flood:risk-update` socket event.
 */
export const useRiskStore = create((set, get) => ({
  risk: null,
  status: 'idle', // idle | loading | ok | error
  error: null,
  fetchedAt: null,

  fetchRisk: async ({ force = false } = {}) => {
    const { status, fetchedAt } = get();
    if (!force && status === 'loading') return;
    if (!force && fetchedAt && Date.now() - fetchedAt < 30000) return;
    set({ status: 'loading' });
    try {
      const res = await api.get('/emergency/flood-risk', { timeout: 25000 });
      set({ risk: res.data?.data || null, status: 'ok', error: null, fetchedAt: Date.now() });
    } catch (err) {
      set({ status: 'error', error: err.response?.data?.error || 'Live risk feed unreachable' });
    }
  },

  /** Merge a `flood:risk-update` socket payload into the current picture. */
  applyUpdate: (payload) => {
    if (!payload || typeof payload !== 'object') return;
    set((s) => ({
      risk: {
        ...(s.risk || {}),
        ...payload,
        score: payload.score ?? payload.riskScore ?? s.risk?.score,
        level: payload.level ?? payload.riskLevel ?? s.risk?.level,
        computedAt: payload.computedAt ?? payload.timestamp ?? new Date().toISOString(),
      },
      status: 'ok',
      fetchedAt: Date.now(),
    }));
  },
}));

export const RISK_META = {
  green: { label: 'Normal', short: 'Normal', color: '#22C55E', text: 'var(--risk-green-text)', soft: 'rgba(34,197,94,0.12)', ring: 'rgba(34,197,94,0.35)' },
  yellow: { label: 'Watch', short: 'Watch', color: '#EAB308', text: 'var(--risk-yellow-text)', soft: 'rgba(234,179,8,0.14)', ring: 'rgba(234,179,8,0.4)' },
  orange: { label: 'High risk', short: 'High', color: '#F97316', text: 'var(--risk-orange-text)', soft: 'rgba(249,115,22,0.14)', ring: 'rgba(249,115,22,0.4)' },
  red: { label: 'Critical', short: 'Critical', color: '#EF4444', text: 'var(--risk-red-text)', soft: 'rgba(239,68,68,0.14)', ring: 'rgba(239,68,68,0.45)' },
};

export const riskMeta = (level) => RISK_META[level] || RISK_META.green;

/** Engine micro-zone (A–E) for a map/legacy zone id, or null. */
export function findLiveZone(risk, id) {
  if (!risk?.zones || !id) return null;
  return risk.zones.find((z) => z.id === id || (z.legacyIds || []).includes(id)) || null;
}
