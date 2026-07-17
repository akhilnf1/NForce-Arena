import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  createTeamSchema,
  inviteToRosterSchema,
  listRosterQuerySchema,
  listTeamsQuerySchema,
  updateTeamSchema,
} from '@nforce/shared';
import { loadConfig } from '../../lib/config.js';
import { NotificationService } from '../notifications/notifications.service.js';
import { AuthRepository } from '../auth/auth.repository.js';
import { AuthService } from '../auth/auth.service.js';
import { TournamentRepository } from '../tournaments/tournaments.repository.js';
import { TournamentService } from '../tournaments/tournaments.service.js';
import { TeamRepository } from './teams.repository.js';
import { TeamService, type RequestContext } from './teams.service.js';

/** Wires the clean-architecture layers (incl. cross-module services) together. */
function buildService(app: FastifyInstance): TeamService {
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
  return new TeamService({
    repo: new TeamRepository(app.prisma),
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
const rosterIdOf = (req: FastifyRequest): string => (req.params as { rosterId: string }).rosterId;

export async function create(req: FastifyRequest, reply: FastifyReply) {
  const input = createTeamSchema.parse(req.body);
  const team = await buildService(req.server).create(req.authUser!, input, ctxOf(req));
  reply.code(201).send({ team });
}

export async function update(req: FastifyRequest, reply: FastifyReply) {
  const input = updateTeamSchema.parse(req.body);
  const team = await buildService(req.server).update(req.authUser!, idOf(req), input, ctxOf(req));
  reply.send({ team });
}

export async function remove(req: FastifyRequest, reply: FastifyReply) {
  await buildService(req.server).delete(req.authUser!, idOf(req), ctxOf(req));
  reply.code(204).send();
}

export async function getOne(req: FastifyRequest, reply: FastifyReply) {
  const team = await buildService(req.server).getById(req.authUser!, idOf(req));
  reply.send({ team });
}

export async function listMine(req: FastifyRequest, reply: FastifyReply) {
  const query = listTeamsQuerySchema.parse(req.query);
  const result = await buildService(req.server).listMine(req.authUser!, query);
  reply.send(result);
}

export async function invite(req: FastifyRequest, reply: FastifyReply) {
  const input = inviteToRosterSchema.parse(req.body);
  const entry = await buildService(req.server).invite(req.authUser!, idOf(req), input, ctxOf(req));
  reply.code(201).send({ rosterEntry: entry });
}

export async function removeRoster(req: FastifyRequest, reply: FastifyReply) {
  const entry = await buildService(req.server).remove(req.authUser!, rosterIdOf(req), ctxOf(req));
  reply.send({ rosterEntry: entry });
}

export async function acceptInvite(req: FastifyRequest, reply: FastifyReply) {
  const entry = await buildService(req.server).accept(req.authUser!, rosterIdOf(req), ctxOf(req));
  reply.send({ rosterEntry: entry });
}

export async function declineInvite(req: FastifyRequest, reply: FastifyReply) {
  const entry = await buildService(req.server).decline(req.authUser!, rosterIdOf(req), ctxOf(req));
  reply.send({ rosterEntry: entry });
}

export async function listMyRoster(req: FastifyRequest, reply: FastifyReply) {
  const query = listRosterQuerySchema.parse(req.query);
  const result = await buildService(req.server).listMyRoster(req.authUser!, query);
  reply.send(result);
}
