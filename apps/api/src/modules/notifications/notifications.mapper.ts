import type { Notification } from '@prisma/client';
import type { NotificationChannel, NotificationStatus, PublicNotification } from '@nforce/shared';

/** Convert a Prisma notification row into the API-safe shape. */
export function toPublicNotification(n: Notification): PublicNotification {
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    channel: n.channel as NotificationChannel,
    status: n.status as NotificationStatus,
    relatedType: n.relatedType,
    relatedId: n.relatedId,
    readAt: n.readAt ? n.readAt.toISOString() : null,
    createdAt: n.createdAt.toISOString(),
  };
}
