import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createRegistrationSchema, listRegistrationsQuerySchema } from '@nforce/shared';
import { loadConfig } from '../../lib/config.js';
import { NotificationService } from '../notifications/notifications.service.js';
import { AuthRepository } from '../auth/auth.repository.js';
import { AuthService } from '../auth/auth.service.js';
import { TournamentRepository } from '../tournaments/tournaments.repository.js';
import { TournamentService } from '../tournaments/tournaments.service.js';
import { RegistrationRepository } from './registrations.repository.js';
import { RegistrationService, type RequestContext } from './registrations.service.js';

/** Wires the clean-architecture layers (incl. cross-module services) together. */
function buildService(app: FastifyInstance): RegistrationService {
  const notifications = new NotificationService(app.prisma, app.email, app.log);
  const tournaments = new TournamentService({
    repo: new TournamentRepository(app.prisma),
    prisma: app.prisma,
    log: app.log,
  });
  const users = new AuthService({
    repo: new AuthRepository(app.prisma),
    prisma: app.prisma,
    notifications,
    config: loadConfig(),
    log: app.log,
    signToken: (payload) => app.jwt.sign(payload),
  });
  return new RegistrationService({
    repo: new RegistrationRepository(app.prisma),
    prisma: app.prisma,
    log: app.log,
    tournaments,
    users,
    notifications,
  });
}

function ctxOf(req: FastifyRequest): RequestContext {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] };
}

const idOf = (req: FastifyRequest): string => (req.params as { id: string }).id;

export async function create(req: FastifyRequest, reply: FastifyReply) {
  const input = createRegistrationSchema.parse(req.body);
  const registration = await buildService(req.server).register(req.authUser!, input, ctxOf(req));
  reply.code(201).send({ registration });
}

export async function listMine(req: FastifyRequest, reply: FastifyReply) {
  const query = listRegistrationsQuerySchema.parse(req.query);
  const result = await buildService(req.server).listMine(req.authUser!, query);
  reply.send(result);
}

export async function listForTournament(req: FastifyRequest, reply: FastifyReply) {
  const query = listRegistrationsQuerySchema.parse(req.query);
  const tournamentId = (req.params as { tournamentId: string }).tournamentId;
  const result = await buildService(req.server).listForTournament(req.authUser!, tournamentId, query);
  reply.send(result);
}

export async function approve(req: FastifyRequest, reply: FastifyReply) {
  const registration = await buildService(req.server).approve(req.authUser!, idOf(req), ctxOf(req));
  reply.send({ registration });
}

export async function reject(req: FastifyRequest, reply: FastifyReply) {
  const registration = await buildService(req.server).reject(req.authUser!, idOf(req), ctxOf(req));
  reply.send({ registration });
}

export async function withdraw(req: FastifyRequest, reply: FastifyReply) {
  const registration = await buildService(req.server).withdraw(req.authUser!, idOf(req), ctxOf(req));
  reply.send({ registration });
}
