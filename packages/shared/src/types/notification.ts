import type { NotificationChannel, NotificationStatus } from './enums.js';

/** API-safe notification representation (dates serialized as ISO strings). */
export interface PublicNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  channel: NotificationChannel;
  status: NotificationStatus;
  relatedType: string | null;
  relatedId: string | null;
  readAt: string | null; // ISO date-time
  createdAt: string; // ISO date-time
}

export interface PaginatedNotifications {
  items: PublicNotification[];
  page: number;
  pageSize: number;
  total: number;
}

export interface UnreadCount {
  count: number;
}
