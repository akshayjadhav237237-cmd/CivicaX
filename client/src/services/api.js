import axios from 'axios';
import toast from 'react-hot-toast';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 20000,
});

// The auth store imports this module, so it is wired in lazily to avoid a circular import at load time.
let authStore = null;
const getAuth = () => authStore?.getState?.();
export const bindAuthStore = (store) => { authStore = store; };

// Free hosting (Render) puts the API to sleep after 15 idle minutes. The first request after that
// waits up to a minute while it starts, so a plain timeout would wrongly report it as down.
// When a request gets no answer, wait for /health to respond, then retry once.
const HEALTH_URL = `${API_BASE_URL.replace(/\/$/, '')}/health`;
const WAKE_LIMIT_MS = 90000;
const WAKE_TOAST = 'server-waking';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let waking = null;
/** Resolves true once the API answers (false after 90 s). Calls made meanwhile share one wait. */
export function waitForServer() {
  if (!waking) {
    toast.loading('Starting the server. On free hosting this can take up to a minute…', { id: WAKE_TOAST });
    waking = (async () => {
      const deadline = Date.now() + WAKE_LIMIT_MS;
      let quickFailures = 0;
      while (Date.now() < deadline) {
        const tried = Date.now();
        try {
          await axios.get(HEALTH_URL, { timeout: Math.max(1000, Math.min(60000, deadline - Date.now())) });
          return true;
        } catch (err) {
          // Any answer from our own server (even an error) means it is awake
          if (err.response && err.response.status < 500) return true;
          // A sleeping server holds the request; one that fails fast again and again is down, not asleep
          if (Date.now() - tried < 5000 && ++quickFailures >= 3) return false;
          await sleep(3000);
        }
      }
      return false;
    })()
      .then((ok) => {
        if (ok) toast.success('Server is ready', { id: WAKE_TOAST, duration: 2500 });
        else toast.error('The server is not responding. Showing what is available offline.', { id: WAKE_TOAST });
        return ok;
      })
      .finally(() => { waking = null; });
  }
  return waking;
}

/** True when a request got no answer at all (timeout or dropped connection) while the device is online. */
export function isUnanswered(error) {
  if (!error || error.response || axios.isCancel(error)) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  return ['ECONNABORTED', 'ETIMEDOUT', 'ERR_NETWORK'].includes(error.code);
}

/** Exchange the httpOnly refresh cookie for a new access token. Returns { accessToken, user } or throws. */
let refreshing = null;
export function refreshSession() {
  if (!refreshing) {
    const call = () => axios
      .post(`${API_BASE_URL}/auth/refresh`, {}, { withCredentials: true, timeout: 15000 })
      .then((res) => res.data?.data);
    refreshing = call()
      .catch(async (err) => {
        if (isUnanswered(err) && await waitForServer()) return call();
        throw err;
      })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

api.interceptors.request.use((config) => {
  const token = getAuth()?.accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

const AUTH_ENDPOINTS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout', '/auth/forgot-password', '/auth/reset-password'];

// Safe to send twice. Anything else (an SOS, a report) may already have reached the server, so it is
// not resent automatically: the person is asked to try again once the server is up.
const RETRY_AFTER_WAKE = (config) => {
  const method = (config.method || 'get').toLowerCase();
  return method === 'get' || method === 'head' || config.url?.includes('/auth/login');
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config || {};
    const status = error.response?.status;
    const isAuthCall = AUTH_ENDPOINTS.some((p) => original.url?.includes(p));
    const auth = getAuth();

    if (isUnanswered(error) && !original._woke) {
      original._woke = true;
      const awake = await waitForServer();
      if (awake && RETRY_AFTER_WAKE(original)) return api(original);
      if (awake) {
        error.message = 'The server was starting up. Please try again.';
        return Promise.reject(error);
      }
    }

    if (status === 401 && !original._retry && !isAuthCall && auth && !auth.offline && auth.isAuthenticated) {
      original._retry = true;
      try {
        const session = await refreshSession();
        if (!session?.accessToken) throw new Error('No session');
        auth.setToken(session.accessToken);
        if (session.user) auth.setUser(session.user);
        original.headers = { ...(original.headers || {}), Authorization: `Bearer ${session.accessToken}` };
        return api(original);
      } catch (refreshErr) {
        // Only end the session when the server actually rejected it (not when it is unreachable)
        if (refreshErr?.response && refreshErr.response.status !== 503) {
          await getAuth()?.logout();
          toast.error('Your session has ended. Please sign in again.', { id: 'session-ended' });
        }
      }
    }

    error.message = error.response?.data?.error || error.message || 'Something went wrong';
    return Promise.reject(error);
  }
);

export default api;
