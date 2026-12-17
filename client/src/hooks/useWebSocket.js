import { useEffect, useRef, useState, useCallback, useSyncExternalStore } from 'react';
import { io } from 'socket.io-client';
import { useAuthStore } from '../stores/authStore';
import { useAlertStore } from '../stores/alertStore';
import { useNotificationStore } from '../stores/notificationStore';
import { useRiskStore } from '../stores/riskStore';
import toast from 'react-hot-toast';

// Explicit VITE_WS_URL → origin of an absolute VITE_API_BASE_URL → same origin (Vite dev proxy)
export const WS_URL = (() => {
  if (import.meta.env.VITE_WS_URL) return import.meta.env.VITE_WS_URL.trim();
  const apiBase = import.meta.env.VITE_API_BASE_URL;
  if (apiBase && /^https?:\/\//.test(apiBase)) return new URL(apiBase).origin;
  return typeof window !== 'undefined' ? window.location.origin : undefined;
})();

// The one app-wide socket, shared with components that need the raw instance (e.g. map panels).
let sharedSocket = null;
const socketSubscribers = new Set();
function publishSocket(socket) {
  sharedSocket = socket;
  socketSubscribers.forEach((fn) => fn(socket));
}

/** The shared socket (null until <App/> connects). Never disconnect it from a component. */
const subscribeSocket = (fn) => {
  socketSubscribers.add(fn);
  return () => socketSubscribers.delete(fn);
};
export function useSharedSocket() {
  return useSyncExternalStore(subscribeSocket, () => sharedSocket, () => null);
}

// Extra per-event listeners (e.g. admin dashboards) dispatched from the single
// app-wide socket, so components never open a second connection.
const eventListeners = new Map();

function dispatch(event, payload) {
  const set = eventListeners.get(event);
  if (set) set.forEach((fn) => fn(payload));
}

/** Subscribe to one socket event on the shared connection opened by <App/>. */
export function useSocketEvent(event, handler) {
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  });
  useEffect(() => {
    if (!event) return undefined;
    const fn = (payload) => handlerRef.current?.(payload);
    if (!eventListeners.has(event)) eventListeners.set(event, new Set());
    eventListeners.get(event).add(fn);
    return () => eventListeners.get(event)?.delete(fn);
  }, [event]);
}

export function useWebSocket() {
  const socketRef = useRef(null);
  const [isConnected, setIsConnected] = useState(false);
  const [reconnectAttempts, setReconnectAttempts] = useState(0);
  
  const MAX_RECONNECT_DELAY = 30000;
  
  const user = useAuthStore((state) => state.user);
  const addAlert = useAlertStore((state) => state.addAlert);
  const updateAlert = useAlertStore((state) => state.updateAlert);
  const updateZoneLevel = useAlertStore((state) => state.updateZoneLevel);
  const addNotification = useNotificationStore((state) => state.addNotification);

  const connect = useCallback(() => {
    if (socketRef.current?.connected) return;

    socketRef.current = io(WS_URL, {
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
      reconnectionDelayMax: MAX_RECONNECT_DELAY,
      randomizationFactor: 0.5,
      withCredentials: true,
      // The server places the socket in its personal/role rooms from this token.
      auth: (cb) => cb({ token: useAuthStore.getState().accessToken || undefined }),
    });

    const socket = socketRef.current;
    publishSocket(socket);

    socket.on('connect', () => {
      setIsConnected(true);
      setReconnectAttempts(0);
      
    });

    socket.onAny((event, payload) => dispatch(event, payload));

    socket.on('disconnect', () => {
      setIsConnected(false);
    });

    socket.io.on('reconnect_attempt', (attempt) => {
      setReconnectAttempts(attempt);
    });

    // Handle incoming events
    socket.on('alert:new', (alert) => {
      addAlert(alert);
      toast.error(`NEW ALERT: ${alert.title}`, {
        duration: 8000,
        icon: '🚨',
        style: { background: '#EF4444', color: '#fff' },
      });
    });

    socket.on('alert:updated', (alert) => {
      updateAlert(alert);
      toast(`Alert Updated: ${alert.title}`, { icon: '⚠️' });
    });

    socket.on('zone:status-change', (data) => {
      if (data.type === 'safe_zone_status') {
        const sz = data.safeZone;
        toast.success(`Relief Camp Update: ${sz.name} is now ${sz.status}`, { icon: '⛺' });
      } else if (data.type === 'threat_level') {
        updateZoneLevel(data.zoneId, data.level);
        toast(`Rain Warning: Zone upgraded to ${data.level.toUpperCase()}`, { 
          icon: '🌧️',
          style: { border: data.level === 'red' ? '2px solid #EF4444' : 'none' }
        });
      }
    });

    socket.on('safety:urgent', (report) => {
      if (['government', 'admin'].includes(user?.role)) {
        const incidentName = (report?.incidentType || report?.category || 'incident').replace(/_/g, ' ').toUpperCase();
        toast.error(`URGENT SAFETY REPORT: ${incidentName}`, {
          duration: 10000,
          icon: '🔴',
          style: { outline: '2px solid #DC2626' }
        });
      }
    });

    // Live basin assessment from the hydrology pipeline
    socket.on('flood:risk-update', (payload) => {
      useRiskStore.getState().applyUpdate(payload);
    });

    socket.on('notification:new', (notification) => {
      addNotification(notification);
      toast(notification.title, { icon: '🔔' });
    });

    // Road closures matter to everyone planning a route.
    socket.on('road:blockage', (c) => {
      toast(`Road closed: ${c.roadName}${c.alternativeRoute ? ` — use ${c.alternativeRoute}` : ''}`, { icon: '🚧', duration: 8000 });
    });
    socket.on('road:cleared', (c) => {
      toast.success(`Road open again: ${c.roadName}`, { icon: '🛣️' });
    });

    return socket;
  }, [user, addAlert, updateAlert, updateZoneLevel, addNotification]);

  useEffect(() => {
    const socket = connect();
    return () => {
      if (socket) socket.disconnect();
      if (sharedSocket === socket) publishSocket(null);
    };
  }, [connect]);

  // A refreshed access token must re-authenticate the socket, or it would fall back to the public channel.
  const accessToken = useAuthStore((state) => state.accessToken);
  const lastToken = useRef(accessToken);
  useEffect(() => {
    if (lastToken.current === accessToken) return;
    lastToken.current = accessToken;
    const s = socketRef.current;
    if (s?.connected) { s.disconnect(); s.connect(); }
  }, [accessToken]);

  return { isConnected, reconnectAttempts };
}
