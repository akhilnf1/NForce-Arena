import type {
  ListNotificationsQuery,
  PaginatedNotifications,
  PublicNotification,
  UnreadCount,
} from '@nforce/shared';
import { apiFetch } from '../../lib/apiClient';

function toQueryString(query: Record<string, unknown> = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

export const notificationsApi = {
  list: (query: Partial<ListNotificationsQuery> = {}) =>
    apiFetch<PaginatedNotifications>(`/notifications${toQueryString(query)}`),

  unreadCount: () => apiFetch<UnreadCount>('/notifications/unread-count'),

  markRead: (id: string) =>
    apiFetch<{ notification: PublicNotification }>(`/notifications/${id}/read`, { method: 'POST' }),

  markAllRead: () => apiFetch<{ updated: number }>('/notifications/read-all', { method: 'POST' }),
};
