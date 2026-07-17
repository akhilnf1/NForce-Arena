import type { PrismaClient, Notification } from '@prisma/client';
import type { FastifyBaseLogger } from 'fastify';
import type { EmailProvider } from '../../adapters/index.js';

export interface NotifyInput {
  userId: string;
  type: string; // e.g. "auth.verify_email"
  title: string;
  body: string;
  relatedType?: string;
  relatedId?: string;
  /** When present, also dispatch an email via the configured adapter. */
  email?: { to: string; html: string; text?: string };
}

/**
 * Writes in-app notifications and (optionally) dispatches an email through the
 * environment-selected email adapter. This is the Phase-1 writer; the full
 * notifications module (feed endpoints, read/unread) lands in Phase 10.
 */
export class NotificationService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly emailProvider: EmailProvider,
    private readonly log: FastifyBaseLogger,
  ) {}

  async notify(input: NotifyInput): Promise<Notification> {
    const notification = await this.prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        channel: input.email ? 'EMAIL' : 'IN_APP',
        relatedType: input.relatedType ?? null,
        relatedId: input.relatedId ?? null,
      },
    });

    if (input.email) {
      try {
        await this.emailProvider.send({
          to: input.email.to,
          subject: input.title,
          html: input.email.html,
          text: input.email.text,
        });
      } catch (err) {
        // Email delivery is best-effort; the in-app record already exists.
        this.log.error({ err, userId: input.userId }, 'Failed to send notification email');
      }
    }

    return notification;
  }
}
