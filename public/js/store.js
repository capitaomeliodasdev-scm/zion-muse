// ============================================================
// APP CCAF — Estado da sessão (store simples com eventos)
// ============================================================
import { api, setToken, getToken } from './api.js';

const listeners = new Set();
export const store = {
  user: null,
  unreadMessages: 0,
  unreadNotifications: 0,

  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  emit() { for (const fn of listeners) fn(); },

  async loadMe() {
    if (!getToken()) { this.user = null; return null; }
    try {
      const d = await api.get('/auth/me');
      this.user = d.user;
      this.unreadMessages = d.unread_messages;
      this.unreadNotifications = d.unread_notifications;
      this.emit();
      return d.user;
    } catch {
      this.user = null;
      this.emit();
      return null;
    }
  },

  async refreshBadges() {
    if (!this.user) return;
    try {
      const [m, n] = await Promise.all([api.get('/messages/unread-count'), api.get('/notifications?limit=1')]);
      this.unreadMessages = m.count;
      this.unreadNotifications = n.unread;
      this.emit();
    } catch { /* silencioso */ }
  },

  logoutLocal() {
    this.user = null;
    setToken(null);
    this.emit();
  },

  async logout() {
    try { await api.post('/auth/logout'); } catch { /* ignora */ }
    this.logoutLocal();
    location.hash = '#/login';
  },
};

export function can(perm) {
  const u = store.user;
  if (!u) return false;
  return u.permissions.includes(perm);
}
export function isStaff() {
  const r = store.user?.role;
  return r === 'admin' || r === 'auxiliar';
}
