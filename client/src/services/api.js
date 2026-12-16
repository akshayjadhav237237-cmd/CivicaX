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

/** Exchange the httpOnly refresh cookie for a new access token. Returns { accessToken, user } or throws. */
let refreshing = null;
export function refreshSession() {
  if (!refreshing) {
    refreshing = axios
      .post(`${API_BASE_URL}/auth/refresh`, {}, { withCredentials: true, timeout: 15000 })
      .then((res) => res.data?.data)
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

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config || {};
    const status = error.response?.status;
    const isAuthCall = AUTH_ENDPOINTS.some((p) => original.url?.includes(p));
    const auth = getAuth();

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
