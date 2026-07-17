import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  createFixtureSchema,
  listFixturesQuerySchema,
  transitionFixtureSchema,
  updateFixtureSchema,
} from '@nforce/shared';
import { loadConfig } from '../../lib/config.js';
import { NotificationService } from '../notifications/notifications.service.js';
import { AuthRepository } from '../auth/auth.repository.js';
import { AuthService } from '../auth/auth.service.js';
import { TournamentRepository } from '../tournaments/tournaments.repository.js';
import { TournamentService } from '../tournaments/tournaments.service.js';
import { TeamRepository } from '../teams/teams.repository.js';
import { TeamService } from '../teams/teams.service.js';
import { GroundRepository } from '../grounds/grounds.repository.js';
import { GroundService } from '../grounds/grounds.service.js';
import { BookingRepository } from '../bookings/bookings.repository.js';
import { BookingService } from '../bookings/bookings.service.js';
import { UmpireRepository } from '../umpires/umpires.repository.js';
import { UmpireService } from '../umpires/umpires.service.js';
import { FixtureRepository } from './fixtures.repository.js';
import { FixtureService, type RequestContext } from './fixtures.service.js';

/** Wires the clean-architecture layers (incl. cross-module services) together. */
function buildService(app: FastifyInstance): FixtureService {
  const notifications = new NotificationService(app.prisma, app.email, app.log);
  const tournaments = new TournamentService({ repo: new TournamentRepository(app.prisma), prisma: app.prisma, log: app.log });
  const users = new AuthService({
    repo: new AuthRepository(app.prisma),
    prisma: app.prisma,
    notifications,
    config: loadConfig(),
    log: app.log,
    signToken: (payload) => app.jwt.sign(payload),
  });
  const teams = new TeamService({
    repo: new TeamRepository(app.prisma),
    prisma: app.prisma,
    log: app.log,
    tournaments,
    users,
    notifications,
  });
  const grounds = new GroundService({ repo: new GroundRepository(app.prisma), prisma: app.prisma, log: app.log });
  const bookings = new BookingService({
    repo: new BookingRepository(app.prisma),
    prisma: app.prisma,
    log: app.log,
    grounds,
    tournaments,
    notifications,
  });
  const fixtures = new FixtureService({
    repo: new FixtureRepository(app.prisma),
    prisma: app.prisma,
    log: app.log,
    tournaments,
    teams,
    grounds,
    bookings,
    notifications,
  });
  // Wire the umpires sync port so reschedules/cancels keep denormalized
  // umpire-assignment windows aligned (breaks the fixtures ↔ umpires cycle —
  // the umpires service reads this same fixtures instance).
  const umpires = new UmpireService({
    repo: new UmpireRepository(app.prisma),
    prisma: app.prisma,
    log: app.log,
    fixtures,
    tournaments,
    users,
    notifications,
  });
  fixtures.attachUmpires(umpires);
  return fixtures;
}

function ctxOf(req: FastifyRequest): RequestContext {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] };
}

const idOf = (req: FastifyRequest): string => (req.params as { id: string }).id;

// --- organizer / admin ---

export async function create(req: FastifyRequest, reply: FastifyReply) {
  const input = createFixtureSchema.parse(req.body);
  const fixture = await buildService(req.server).schedule(req.authUser!, input, ctxOf(req));
  reply.code(201).send({ fixture });
}

export async function update(req: FastifyRequest, reply: FastifyReply) {
  const input = updateFixtureSchema.parse(req.body);
  const fixture = await buildService(req.server).update(req.authUser!, idOf(req), input, ctxOf(req));
  reply.send({ fixture });
}

export async function transition(req: FastifyRequest, reply: FastifyReply) {
  const { action } = transitionFixtureSchema.parse(req.body);
  const fixture = await buildService(req.server).transition(req.authUser!, idOf(req), action, ctxOf(req));
  reply.send({ fixture });
}

export async function remove(req: FastifyRequest, reply: FastifyReply) {
  await buildService(req.server).delete(req.authUser!, idOf(req), ctxOf(req));
  reply.code(204).send();
}

export async function listMine(req: FastifyRequest, reply: FastifyReply) {
  const query = listFixturesQuerySchema.parse(req.query);
  const result = await buildService(req.server).listMine(req.authUser!, query);
  reply.send(result);
}

// --- public ---

export async function listForTournament(req: FastifyRequest, reply: FastifyReply) {
  const query = listFixturesQuerySchema.parse(req.query);
  const tournamentId = (req.params as { tournamentId: string }).tournamentId;
  const result = await buildService(req.server).listForTournament(tournamentId, query);
  reply.send(result);
}

export async function getById(req: FastifyRequest, reply: FastifyReply) {
  const fixture = await buildService(req.server).getPublic(idOf(req));
  reply.send({ fixture });
}
