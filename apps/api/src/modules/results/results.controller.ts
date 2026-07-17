import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { enterResultSchema } from '@nforce/shared';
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
import { ResultRepository } from './results.repository.js';
import { ResultService, type RequestContext } from './results.service.js';

/** Wires the clean-architecture layers (incl. cross-module services) together. */
function buildService(app: FastifyInstance): ResultService {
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
  // Read-only fixtures use here (getPublic + markCompleted); no umpire-sync wiring needed.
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
  return new ResultService({
    repo: new ResultRepository(app.prisma),
    prisma: app.prisma,
    log: app.log,
    fixtures,
    tournaments,
    teams,
    notifications,
  });
}

function ctxOf(req: FastifyRequest): RequestContext {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] };
}

// --- organizer / admin ---

export async function enterResult(req: FastifyRequest, reply: FastifyReply) {
  const input = enterResultSchema.parse(req.body);
  const fixtureId = (req.params as { fixtureId: string }).fixtureId;
  const result = await buildService(req.server).enterResult(req.authUser!, fixtureId, input, ctxOf(req));
  reply.send({ result });
}

// --- public ---

export async function getForFixture(req: FastifyRequest, reply: FastifyReply) {
  const fixtureId = (req.params as { fixtureId: string }).fixtureId;
  const result = await buildService(req.server).getForFixture(fixtureId);
  reply.send({ result });
}

export async function getStandings(req: FastifyRequest, reply: FastifyReply) {
  const tournamentId = (req.params as { tournamentId: string }).tournamentId;
  const standings = await buildService(req.server).getStandings(tournamentId);
  reply.send(standings);
}
