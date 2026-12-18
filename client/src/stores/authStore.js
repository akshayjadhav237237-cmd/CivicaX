import { create } from 'zustand';
import api, { refreshSession, bindAuthStore } from '../services/api';

const USER_KEY = 'civicax_user';
const TOKEN_KEY = 'civicax_token';
const OFFLINE_KEY = 'civicax_offline';
// Non-secret hint that a refresh cookie may exist, so first-time visitors don't hit /auth/refresh
const HINT_KEY = 'civicax_session_hint';

/** Demo accounts (password: demo1234) — usable offline when the API cannot be reached. */
export const DEMO_ACCOUNTS = [
  { email: 'citizen@civicax.demo', role: 'citizen', label: 'Citizen', name: 'Priya Rawat', city: 'Kedarnath' },
  { email: 'responder@civicax.demo', role: 'responder', label: 'Responder', name: 'Inspector Negi (SDRF)', city: 'Gaurikund' },
  { email: 'dept@civicax.demo', role: 'department_op', label: 'Department', name: 'Ramesh Bisht (PWD)', city: 'Rudraprayag' },
  { email: 'gov@civicax.demo', role: 'government', label: 'Government', name: 'Collector Singh', city: 'Rudraprayag' },
  { email: 'admin@civicax.demo', role: 'admin', label: 'Admin', name: 'Admin CivicaX', city: 'Dehradun' },
];
export const DEMO_PASSWORD = 'demo1234';

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { if (v === null || v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } };
const readUser = () => { try { return JSON.parse(read(USER_KEY) || 'null'); } catch { return null; } };

const storedUser = readUser();
const storedToken = read(TOKEN_KEY);
const storedOffline = read(OFFLINE_KEY) === '1';

const isNetworkError = (err) => !err?.response;
const errorOf = (err, fallback) => ({
  success: false,
  error: err?.response?.data?.error || (isNetworkError(err) ? 'Cannot reach the CivicaX server. Check your connection and try again.' : fallback),
  field: err?.response?.data?.field || null,
  code: err?.response?.data?.code || (isNetworkError(err) ? 'NETWORK_ERROR' : 'ERROR'),
});

export const useAuthStore = create((set, get) => ({
  user: storedUser,
  accessToken: storedToken,
  offline: storedOffline,
  isAuthenticated: !!storedUser && (!!storedToken || storedOffline),
  // While a stored session is verified we render optimistically; isLoading only gates first paint without a stored user
  isLoading: false,
  hasChecked: false,

  /** Persist a server-issued session. */
  _setSession: (user, accessToken) => {
    write(USER_KEY, JSON.stringify(user));
    write(TOKEN_KEY, accessToken);
    write(OFFLINE_KEY, null);
    write(HINT_KEY, '1');
    set({ user, accessToken, offline: false, isAuthenticated: true, isLoading: false });
  },

  setToken: (token) => {
    write(TOKEN_KEY, token);
    set({ accessToken: token });
  },

  setUser: (user) => {
    write(USER_KEY, user ? JSON.stringify(user) : null);
    set({ user });
  },

  _clear: () => {
    write(USER_KEY, null);
    write(TOKEN_KEY, null);
    write(OFFLINE_KEY, null);
    write(HINT_KEY, null);
    // Forget saved flood data and alerts so the next person on a shared phone starts clean
    navigator.serviceWorker?.controller?.postMessage({ type: 'CLEAR_DATA' });
    set({ user: null, accessToken: null, offline: false, isAuthenticated: false, isLoading: false });
  },

  /** Verify the stored session on app start (or recover one from the refresh cookie). */
  checkAuth: async () => {
    const { accessToken, offline, user } = get();
    if (offline) {
      // Try to upgrade an offline demo session to a real one once the server is reachable
      const demo = DEMO_ACCOUNTS.find((d) => d.email === user?.email);
      if (demo) {
        try {
          const res = await api.post('/auth/login', { email: demo.email, password: DEMO_PASSWORD });
          get()._setSession(res.data.data.user, res.data.data.accessToken);
        } catch { /* still offline */ }
      }
      set({ hasChecked: true });
      return;
    }
    try {
      if (accessToken) {
        const res = await api.get('/auth/me');
        const verified = res.data?.data?.user;
        if (verified) get()._setSession(verified, get().accessToken);
      } else if (read(HINT_KEY)) {
        // No token in storage: the httpOnly refresh cookie may still hold a session
        const session = await refreshSession();
        if (session?.user) get()._setSession(session.user, session.accessToken);
      }
    } catch (err) {
      if (!isNetworkError(err) && err?.response?.status !== 503) {
        if (accessToken) get()._clear();
        else write(HINT_KEY, null);
      }
      // Network/503: keep the stored session; requests will retry when the server is back
    } finally {
      set({ hasChecked: true, isLoading: false });
    }
  },

  login: async (email, password) => {
    const normalized = (email || '').trim().toLowerCase();
    set({ isLoading: true });
    try {
      const res = await api.post('/auth/login', { email: normalized, password });
      const { user, accessToken } = res.data.data;
      get()._setSession(user, accessToken);
      return { success: true, user };
    } catch (err) {
      set({ isLoading: false });
      // Server unreachable: allow demo accounts to explore the app in offline mode
      const demo = DEMO_ACCOUNTS.find((d) => d.email === normalized);
      if (isNetworkError(err) && demo && password === DEMO_PASSWORD) {
        const user = { id: `offline-${demo.role}`, name: demo.name, email: demo.email, role: demo.role, city: demo.city, isDemo: true, offline: true };
        write(USER_KEY, JSON.stringify(user));
        write(TOKEN_KEY, null);
        write(OFFLINE_KEY, '1');
        set({ user, accessToken: null, offline: true, isAuthenticated: true });
        return { success: true, user, offline: true };
      }
      return errorOf(err, 'Sign in failed');
    }
  },

  register: async (data) => {
    set({ isLoading: true });
    try {
      const res = await api.post('/auth/register', data);
      const { user, accessToken } = res.data.data;
      get()._setSession(user, accessToken);
      return { success: true, user, message: res.data.message };
    } catch (err) {
      set({ isLoading: false });
      return errorOf(err, 'Could not create your account');
    }
  },

  logout: async () => {
    const wasOffline = get().offline;
    get()._clear();
    if (!wasOffline) {
      try { await api.post('/auth/logout'); } catch { /* cookie expires on its own */ }
    }
  },

  updateProfile: async (updates) => {
    if (get().offline) {
      const merged = { ...get().user, ...updates };
      get().setUser(merged);
      return { success: true };
    }
    try {
      const res = await api.put('/auth/me', updates);
      const updated = res.data?.data?.user;
      if (updated) get().setUser(updated);
      return { success: true };
    } catch (err) {
      return errorOf(err, 'Could not save your profile');
    }
  },
}));

bindAuthStore(useAuthStore);
