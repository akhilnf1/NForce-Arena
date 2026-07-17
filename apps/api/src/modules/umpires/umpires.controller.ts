import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { applyToFixtureSchema, assignUmpireSchema, listAssignmentsQuerySchema } from '@nforce/shared';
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
import { FixtureRepository } from '../fixtures/fixtures.repository.js';
import { FixtureService } from '../fixtures/fixtures.service.js';
import { UmpireRepository } from './umpires.repository.js';
import { UmpireService, type RequestContext } from './umpires.service.js';

/** Wires the clean-architecture layers (incl. cross-module services) together. */
function buildService(app: FastifyInstance): UmpireService {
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
  const teams = new TeamService({ repo: new TeamRepository(app.prisma), prisma: app.prisma, log: app.log, tournaments, users, notifications });
  const grounds = new GroundService({ repo: new GroundRepository(app.prisma), prisma: app.prisma, log: app.log });
  const bookings = new BookingService({ repo: new BookingRepository(app.prisma), prisma: app.prisma, log: app.log, grounds, tournaments, notifications });
  // The fixtures service here is used only to read fixtures, so it needs no umpire sync wiring.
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
  return new UmpireService({
    repo: new UmpireRepository(app.prisma),
    prisma: app.prisma,
    log: app.log,
    fixtures,
    tournaments,
    users,
    notifications,
  });
}

function ctxOf(req: FastifyRequest): RequestContext {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] };
}

const idOf = (req: FastifyRequest): string => (req.params as { id: string }).id;

// --- umpire (self) ---

export async function apply(req: FastifyRequest, reply: FastifyReply) {
  const input = applyToFixtureSchema.parse(req.body);
  const assignment = await buildService(req.server).apply(req.authUser!, input, ctxOf(req));
  reply.code(201).send({ assignment });
}

export async function listMine(req: FastifyRequest, reply: FastifyReply) {
  const query = listAssignmentsQuerySchema.parse(req.query);
  const result = await buildService(req.server).listMine(req.authUser!, query);
  reply.send(result);
}

export async function withdraw(req: FastifyRequest, reply: FastifyReply) {
  const assignment = await buildService(req.server).withdraw(req.authUser!, idOf(req), ctxOf(req));
  reply.send({ assignment });
}

// --- organizer (fixture owner / admin) ---

export async function assign(req: FastifyRequest, reply: FastifyReply) {
  const input = assignUmpireSchema.parse(req.body);
  const assignment = await buildService(req.server).assign(req.authUser!, input, ctxOf(req));
  reply.code(201).send({ assignment });
}

export async function listForFixture(req: FastifyRequest, reply: FastifyReply) {
  const query = listAssignmentsQuerySchema.parse(req.query);
  const fixtureId = (req.params as { fixtureId: string }).fixtureId;
  const result = await buildService(req.server).listForFixture(req.authUser!, fixtureId, query);
  reply.send(result);
}

export async function accept(req: FastifyRequest, reply: FastifyReply) {
  const assignment = await buildService(req.server).accept(req.authUser!, idOf(req), ctxOf(req));
  reply.send({ assignment });
}

export async function decline(req: FastifyRequest, reply: FastifyReply) {
  const assignment = await buildService(req.server).decline(req.authUser!, idOf(req), ctxOf(req));
  reply.send({ assignment });
}

// --- shared (authenticated) ---

export async function getById(req: FastifyRequest, reply: FastifyReply) {
  const assignment = await buildService(req.server).getById(req.authUser!, idOf(req));
  reply.send({ assignment });
}
