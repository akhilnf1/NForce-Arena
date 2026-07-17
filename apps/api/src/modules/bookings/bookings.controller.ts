import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createBookingSchema, listBookingsQuerySchema } from '@nforce/shared';
import { NotificationService } from '../notifications/notifications.service.js';
import { GroundRepository } from '../grounds/grounds.repository.js';
import { GroundService } from '../grounds/grounds.service.js';
import { TournamentRepository } from '../tournaments/tournaments.repository.js';
import { TournamentService } from '../tournaments/tournaments.service.js';
import { BookingRepository } from './bookings.repository.js';
import { BookingService, type RequestContext } from './bookings.service.js';

/** Wires the clean-architecture layers (incl. cross-module services) together. */
function buildService(app: FastifyInstance): BookingService {
  const notifications = new NotificationService(app.prisma, app.email, app.log);
  const grounds = new GroundService({
    repo: new GroundRepository(app.prisma),
    prisma: app.prisma,
    log: app.log,
  });
  const tournaments = new TournamentService({
    repo: new TournamentRepository(app.prisma),
    prisma: app.prisma,
    log: app.log,
  });
  return new BookingService({
    repo: new BookingRepository(app.prisma),
    prisma: app.prisma,
    log: app.log,
    grounds,
    tournaments,
    notifications,
  });
}

function ctxOf(req: FastifyRequest): RequestContext {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] };
}

const idOf = (req: FastifyRequest): string => (req.params as { id: string }).id;

// --- requester (organizer / admin) ---

export async function create(req: FastifyRequest, reply: FastifyReply) {
  const input = createBookingSchema.parse(req.body);
  const booking = await buildService(req.server).request(req.authUser!, input, ctxOf(req));
  reply.code(201).send({ booking });
}

export async function listMine(req: FastifyRequest, reply: FastifyReply) {
  const query = listBookingsQuerySchema.parse(req.query);
  const result = await buildService(req.server).listMine(req.authUser!, query);
  reply.send(result);
}

export async function cancel(req: FastifyRequest, reply: FastifyReply) {
  const booking = await buildService(req.server).cancel(req.authUser!, idOf(req), ctxOf(req));
  reply.send({ booking });
}

// --- ground owner / admin ---

export async function listIncoming(req: FastifyRequest, reply: FastifyReply) {
  const query = listBookingsQuerySchema.parse(req.query);
  const result = await buildService(req.server).listIncoming(req.authUser!, query);
  reply.send(result);
}

export async function confirm(req: FastifyRequest, reply: FastifyReply) {
  const booking = await buildService(req.server).confirm(req.authUser!, idOf(req), ctxOf(req));
  reply.send({ booking });
}

export async function reject(req: FastifyRequest, reply: FastifyReply) {
  const booking = await buildService(req.server).reject(req.authUser!, idOf(req), ctxOf(req));
  reply.send({ booking });
}

// --- shared (authenticated) ---

export async function getById(req: FastifyRequest, reply: FastifyReply) {
  const booking = await buildService(req.server).getById(req.authUser!, idOf(req));
  reply.send({ booking });
}
