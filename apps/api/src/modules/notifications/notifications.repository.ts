import type { PrismaClient, Prisma, Notification } from '@prisma/client';

export interface ListArgs {
  where: Prisma.NotificationWhereInput;
  skip: number;
  take: number;
}

/** Data-access layer for the notification feed (reader side). No business rules here. */
export class NotificationRepository {
  constructor(private readonly prisma: PrismaClient) {}

  list({ where, skip, take }: ListArgs): Promise<[Notification[], number]> {
    return this.prisma.$transaction([
      this.prisma.notification.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      this.prisma.notification.count({ where }),
    ]);
  }

  countUnread(userId: string): Promise<number> {
    return this.prisma.notification.count({ where: { userId, status: 'UNREAD' } });
  }

  /** Scoped fetch — a user can only ever address their own notifications. */
  findByIdForUser(id: string, userId: string): Promise<Notification | null> {
    return this.prisma.notification.findFirst({ where: { id, userId } });
  }

  markRead(id: string, readAt: Date): Promise<Notification> {
    return this.prisma.notification.update({ where: { id }, data: { status: 'READ', readAt } });
  }

  markAllRead(userId: string, readAt: Date): Promise<Prisma.BatchPayload> {
    return this.prisma.notification.updateMany({
      where: { userId, status: 'UNREAD' },
      data: { status: 'READ', readAt },
    });
  }
}
