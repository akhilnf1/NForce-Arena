import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { listNotificationsQuerySchema } from '@nforce/shared';
import { NotificationRepository } from './notifications.repository.js';
import { NotificationFeedService } from './notifications.feed.service.js';

/** Builds the reader service (repository → service). */
function buildService(app: FastifyInstance): NotificationFeedService {
  return new NotificationFeedService({ repo: new NotificationRepository(app.prisma), log: app.log });
}

const idOf = (req: FastifyRequest): string => (req.params as { id: string }).id;

export async function list(req: FastifyRequest, reply: FastifyReply) {
  const query = listNotificationsQuerySchema.parse(req.query);
  const result = await buildService(req.server).list(req.authUser!, query);
  reply.send(result);
}

export async function unreadCount(req: FastifyRequest, reply: FastifyReply) {
  const result = await buildService(req.server).unreadCount(req.authUser!);
  reply.send(result);
}

export async function markRead(req: FastifyRequest, reply: FastifyReply) {
  const notification = await buildService(req.server).markRead(req.authUser!, idOf(req));
  reply.send({ notification });
}

export async function markAllRead(req: FastifyRequest, reply: FastifyReply) {
  const result = await buildService(req.server).markAllRead(req.authUser!);
  reply.send(result);
}
