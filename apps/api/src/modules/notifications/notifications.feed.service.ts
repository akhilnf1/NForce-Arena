import type { FastifyBaseLogger } from 'fastify';
import type { Prisma } from '@prisma/client';
import type {
  ListNotificationsQuery,
  PaginatedNotifications,
  PublicNotification,
  UnreadCount,
} from '@nforce/shared';
import { NotFoundError } from '../../lib/errors.js';
import type { AuthUser } from '../../plugins/auth.js';
import type { NotificationRepository } from './notifications.repository.js';
import { toPublicNotification } from './notifications.mapper.js';

export interface NotificationFeedServiceDeps {
  repo: NotificationRepository;
  log: FastifyBaseLogger;
  /** Injected clock so tests can control read timestamps. */
  now?: () => Date;
}

/**
 * Reader side of the notifications module — the in-app feed. Every operation is
 * scoped to the caller (`actor.sub`): a user can only ever see or mutate their own
 * notifications. The writer (`NotificationService.notify`) lives alongside this and
 * is used by every other module to create rows.
 */
export class NotificationFeedService {
  private readonly now: () => Date;
  constructor(private readonly deps: NotificationFeedServiceDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  /** The caller's own notifications, newest first, optionally filtered by status. */
  async list(actor: AuthUser, query: ListNotificationsQuery): Promise<PaginatedNotifications> {
    const where: Prisma.NotificationWhereInput = {
      userId: actor.sub,
      ...(query.status ? { status: query.status } : {}),
    };
    const [rows, total] = await this.deps.repo.list({
      where,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });
    return { items: rows.map(toPublicNotification), page: query.page, pageSize: query.pageSize, total };
  }

  /** How many of the caller's notifications are unread (for a nav badge). */
  async unreadCount(actor: AuthUser): Promise<UnreadCount> {
    return { count: await this.deps.repo.countUnread(actor.sub) };
  }

  /** Mark one of the caller's notifications read (idempotent). */
  async markRead(actor: AuthUser, id: string): Promise<PublicNotification> {
    const existing = await this.deps.repo.findByIdForUser(id, actor.sub);
    if (!existing) throw new NotFoundError('Notification not found');
    if (existing.status === 'READ') return toPublicNotification(existing);
    return toPublicNotification(await this.deps.repo.markRead(id, this.now()));
  }

  /** Mark all of the caller's unread notifications read. */
  async markAllRead(actor: AuthUser): Promise<{ updated: number }> {
    const { count } = await this.deps.repo.markAllRead(actor.sub, this.now());
    return { updated: count };
  }
}
