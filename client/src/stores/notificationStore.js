import { create } from 'zustand';
import api from '../services/api';

// No placeholder notifications: the list only ever shows what the server (or the live socket) delivered.
const DEFAULT_NOTIFICATIONS = [];

export const useNotificationStore = create((set) => ({
  notifications: DEFAULT_NOTIFICATIONS,
  unreadCount: 0,
  isLoading: false,
  isOpen: false,

  toggleDrawer: () => set((state) => ({ isOpen: !state.isOpen })),
  closeDrawer: () => set({ isOpen: false }),

  fetchNotifications: async () => {
    try {
      set({ isLoading: true });
      const res = await api.get('/notifications');
      const payload = res.data?.data || res.data || {};
      let list = [];
      if (Array.isArray(payload.notifications)) {
        list = payload.notifications;
      } else if (Array.isArray(payload)) {
        list = payload;
      } else if (Array.isArray(res.data)) {
        list = res.data;
      } else {
        list = DEFAULT_NOTIFICATIONS;  // unexpected payload shape
      }
      const count = typeof payload.unreadCount === 'number' ? payload.unreadCount : list.filter(n => !n.isRead).length;
      set({ notifications: list, unreadCount: count });
    } catch (err) {
      // Keep whatever we already have (e.g. socket-delivered notifications) when the API is unreachable
      console.warn('Failed to fetch notifications:', err.message);
    } finally {
      set({ isLoading: false });
    }
  },

  addNotification: (notification) => {
    set((state) => {
      const current = Array.isArray(state.notifications) ? state.notifications : [];
      return {
        notifications: [notification, ...current],
        unreadCount: (state.unreadCount || 0) + 1,
      };
    });
  },

  markAsRead: async (id) => {
    try {
      await api.put(`/notifications/${id}/read`).catch(() => {});
      set((state) => {
        const current = Array.isArray(state.notifications) ? state.notifications : [];
        return {
          notifications: current.map((n) =>
            n.id === id ? { ...n, isRead: true } : n
          ),
          unreadCount: current.find((n) => n.id === id && !n.isRead) ? Math.max(0, (state.unreadCount || 0) - 1) : state.unreadCount,
        };
      });
    } catch (err) {
      console.error('Failed to mark read:', err);
    }
  },

  markAllAsRead: async () => {
    try {
      await api.put('/notifications/read-all').catch(() => {});
      set((state) => {
        const current = Array.isArray(state.notifications) ? state.notifications : [];
        return {
          notifications: current.map((n) => ({ ...n, isRead: true })),
          unreadCount: 0,
        };
      });
    } catch (err) {
      console.error('Failed to mark all read:', err);
    }
  },
}));
