import type { FastifyBaseLogger } from 'fastify';
import type { Prisma, PrismaClient } from '@prisma/client';
import type {
  CreateFixtureInput,
  FixtureStatus,
  FixtureTransition,
  ListFixturesQuery,
  PaginatedFixtures,
  PublicFixture,
  PublicTeam,
  PublicTournament,
  UpdateFixtureInput,
} from '@nforce/shared';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors.js';
import { writeAudit } from '../audit/audit.service.js';
import type { AuthUser } from '../../plugins/auth.js';
import type { TournamentService } from '../tournaments/tournaments.service.js';
import type { TeamService } from '../teams/teams.service.js';
import type { GroundService } from '../grounds/grounds.service.js';
import type { BookingService } from '../bookings/bookings.service.js';
import type { NotificationService } from '../notifications/notifications.service.js';
import type { FixtureRepository, FixtureWithRelations } from './fixtures.repository.js';
import { toPublicFixture } from './fixtures.mapper.js';

/** Request context threaded into services for auditing. */
export interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

export interface FixtureServiceDeps {
  repo: FixtureRepository;
  prisma: PrismaClient;
  log: FastifyBaseLogger;
  tournaments: TournamentService;
  teams: TeamService;
  grounds: GroundService;
  bookings: BookingService;
  notifications: NotificationService;
}

/**
 * The slice of the umpires module that the fixtures module drives on a
 * reschedule/cancel. Wired via `attachUmpires` (rather than a constructor dep) to
 * break the otherwise-circular fixtures ↔ umpires service dependency: the umpires
 * service reads fixtures, so fixtures cannot depend on it at construction time.
 */
export interface UmpireSyncPort {
  syncFixtureWindow(fixtureId: string, startTime: Date, endTime: Date): Promise<void>;
  releaseFixture(fixtureId: string): Promise<void>;
}

/** Allowed target statuses from each status — the guarded fixture state machine. */
const TRANSITIONS: Record<FixtureStatus, FixtureStatus[]> = {
  SCHEDULED: ['POSTPONED', 'COMPLETED', 'CANCELLED'],
  POSTPONED: ['SCHEDULED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

/** Organizer action → the status it transitions the fixture into. */
const ACTION_TARGET: Record<FixtureTransition, FixtureStatus> = {
  postpone: 'POSTPONED',
  resume: 'SCHEDULED',
  complete: 'COMPLETED',
  cancel: 'CANCELLED',
};

/** Past-tense event word for a transition, used in team-manager notifications. */
const ACTION_EVENT: Record<FixtureTransition, string> = {
  postpone: 'postponed',
  resume: 'resumed',
  complete: 'completed',
  cancel: 'cancelled',
};

export class FixtureService {
  private umpires?: UmpireSyncPort;
  constructor(private readonly deps: FixtureServiceDeps) {}

  /**
   * Wire the umpires sync port after construction (see {@link UmpireSyncPort}).
   * Only the instance that handles reschedules/cancels needs this; a fixture
   * service built merely to read fixtures (e.g. inside the umpires module) skips it.
   */
  attachUmpires(umpires: UmpireSyncPort): void {
    this.umpires = umpires;
  }

  /** An organizer schedules a match within their tournament. */
  async schedule(actor: AuthUser, input: CreateFixtureInput, ctx: RequestContext): Promise<PublicFixture> {
    const tournament = await this.deps.tournaments.getById(input.tournamentId);
    this.assertOwnsTournament(actor, tournament);

    if (input.homeTeamId && input.awayTeamId && input.homeTeamId === input.awayTeamId) {
      throw new BadRequestError('A fixture needs two different teams');
    }
    const home = input.homeTeamId ? await this.requireTeamInTournament(input.homeTeamId, tournament.id) : null;
    const away = input.awayTeamId ? await this.requireTeamInTournament(input.awayTeamId, tournament.id) : null;

    // A directly-set ground is validated; a booking (below) supplies its own ground.
    if (!input.bookingId && input.groundId) {
      await this.deps.grounds.getById(input.groundId); // 404 if missing
    }

    const created = await this.deps.repo.create({
      tournamentId: tournament.id,
      homeTeamId: home?.id ?? null,
      awayTeamId: away?.id ?? null,
      groundId: input.bookingId ? null : (input.groundId ?? null),
      round: input.round ?? null,
      matchNumber: input.matchNumber ?? null,
      scheduledStart: input.scheduledStart,
      scheduledEnd: input.scheduledEnd,
      status: 'SCHEDULED',
    });

    let fixture = created;
    if (input.bookingId) {
      const booking = await this.deps.bookings.attachToFixture(
        actor,
        input.bookingId,
        created.id,
        input.scheduledStart,
        input.scheduledEnd,
        ctx,
      );
      // The booking supplies the ground; re-read the fixture with the link populated.
      fixture = await this.deps.repo.update(created.id, { ground: { connect: { id: booking.groundId } } });
    }

    await this.audit(actor, 'fixture.scheduled', fixture.id, ctx);
    await this.notifyTeams([home, away], fixture, 'scheduled');
    return toPublicFixture(fixture);
  }

  /** Reschedule / edit a fixture (owner of the tournament, or admin). */
  async update(actor: AuthUser, id: string, input: UpdateFixtureInput, ctx: RequestContext): Promise<PublicFixture> {
    const fixture = await this.requireFixture(id);
    const tournament = await this.deps.tournaments.getById(fixture.tournamentId);
    this.assertOwnsTournament(actor, tournament);

    const data: Prisma.FixtureUpdateInput = {};

    // Team (re)assignment — validate membership in the same tournament.
    let home: PublicTeam | null = null;
    let away: PublicTeam | null = null;
    if (input.homeTeamId !== undefined) {
      if (input.homeTeamId === null) data.homeTeam = { disconnect: true };
      else {
        home = await this.requireTeamInTournament(input.homeTeamId, fixture.tournamentId);
        data.homeTeam = { connect: { id: home.id } };
      }
    }
    if (input.awayTeamId !== undefined) {
      if (input.awayTeamId === null) data.awayTeam = { disconnect: true };
      else {
        away = await this.requireTeamInTournament(input.awayTeamId, fixture.tournamentId);
        data.awayTeam = { connect: { id: away.id } };
      }
    }
    // Guard against home === away using the resulting pair (new value or existing).
    const resultHome = input.homeTeamId !== undefined ? input.homeTeamId : fixture.homeTeamId;
    const resultAway = input.awayTeamId !== undefined ? input.awayTeamId : fixture.awayTeamId;
    if (resultHome && resultAway && resultHome === resultAway) {
      throw new BadRequestError('A fixture needs two different teams');
    }

    if (input.round !== undefined) data.round = input.round;
    if (input.matchNumber !== undefined) data.matchNumber = input.matchNumber;

    const newStart = input.scheduledStart ?? fixture.scheduledStart;
    const newEnd = input.scheduledEnd ?? fixture.scheduledEnd;
    if (newStart >= newEnd) throw new BadRequestError('scheduledStart must be before scheduledEnd');
    if (input.scheduledStart !== undefined) data.scheduledStart = input.scheduledStart;
    if (input.scheduledEnd !== undefined) data.scheduledEnd = input.scheduledEnd;
    const timesChanged = input.scheduledStart !== undefined || input.scheduledEnd !== undefined;

    // Booking (de)linking — a booking supplies the ground and its window mirrors the fixture.
    let attachedNow = false;
    if (input.bookingId !== undefined) {
      if (input.bookingId === null) {
        if (fixture.booking) await this.deps.bookings.detachFixture(fixture.booking.id);
      } else if (!fixture.booking || fixture.booking.id !== input.bookingId) {
        if (fixture.booking) throw new ConflictError('Detach the current booking before attaching another');
        const booking = await this.deps.bookings.attachToFixture(actor, input.bookingId, id, newStart, newEnd, ctx);
        data.ground = { connect: { id: booking.groundId } };
        attachedNow = true;
      }
    } else if (input.groundId !== undefined) {
      // A ground may only be set directly when no booking dictates it.
      if (fixture.booking) throw new ConflictError('Detach the booking before changing the ground');
      if (input.groundId === null) data.ground = { disconnect: true };
      else {
        await this.deps.grounds.getById(input.groundId); // 404 if missing
        data.ground = { connect: { id: input.groundId } };
      }
    }

    // Keep an already-linked booking's window in sync on a reschedule.
    if (timesChanged && !attachedNow) {
      const stillLinked = input.bookingId === null ? null : fixture.booking?.id;
      if (stillLinked) await this.deps.bookings.syncFixtureWindow(stillLinked, newStart, newEnd);
    }

    // Keep denormalized umpire-assignment windows aligned (Phase 8).
    if (timesChanged) await this.umpires?.syncFixtureWindow(id, newStart, newEnd);

    const updated = await this.deps.repo.update(id, data);
    await this.audit(actor, 'fixture.updated', id, ctx);
    if (timesChanged) await this.notifyTeams([home, away], updated, 'rescheduled', updated);
    return toPublicFixture(updated);
  }

  /** Drive the fixture status machine (postpone / resume / complete / cancel). */
  async transition(
    actor: AuthUser,
    id: string,
    action: FixtureTransition,
    ctx: RequestContext,
  ): Promise<PublicFixture> {
    const fixture = await this.requireFixture(id);
    const tournament = await this.deps.tournaments.getById(fixture.tournamentId);
    this.assertOwnsTournament(actor, tournament);

    const from = fixture.status as FixtureStatus;
    const target = ACTION_TARGET[action];
    if (!TRANSITIONS[from].includes(target)) {
      throw new ConflictError(`Cannot ${action} a fixture in status ${from}`);
    }

    // A cancelled fixture releases its reserved slot and its umpire assignments.
    if (target === 'CANCELLED') {
      if (fixture.booking) await this.deps.bookings.detachFixture(fixture.booking.id);
      await this.umpires?.releaseFixture(id);
    }

    const updated = await this.deps.repo.update(id, { status: target });
    await this.audit(actor, `fixture.${action}`, id, ctx);
    await this.notifyTeams([null, null], updated, ACTION_EVENT[action], updated);
    return toPublicFixture(updated);
  }

  /** Delete a fixture (owner/admin). Releases any linked booking first. */
  async delete(actor: AuthUser, id: string, ctx: RequestContext): Promise<void> {
    const fixture = await this.requireFixture(id);
    const tournament = await this.deps.tournaments.getById(fixture.tournamentId);
    this.assertOwnsTournament(actor, tournament);
    if (fixture.booking) await this.deps.bookings.detachFixture(fixture.booking.id);
    await this.deps.repo.delete(id); // umpire assignments cascade
    await this.audit(actor, 'fixture.deleted', id, ctx);
  }

  /** Public detail — fixtures are public information. */
  async getPublic(id: string): Promise<PublicFixture> {
    return toPublicFixture(await this.requireFixture(id));
  }

  /**
   * Cross-module setter (no state-machine guard) used by the results module to
   * mark a fixture COMPLETED when its result is entered. Idempotent.
   */
  async markCompleted(id: string): Promise<void> {
    await this.deps.repo.update(id, { status: 'COMPLETED' });
  }

  /** Public browse of a (non-draft) tournament's fixtures. */
  async listForTournament(tournamentId: string, query: ListFixturesQuery): Promise<PaginatedFixtures> {
    await this.deps.tournaments.getPublic(tournamentId); // 404 if missing/draft
    const where: Prisma.FixtureWhereInput = {
      tournamentId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.round ? { round: query.round } : {}),
    };
    return this.page(where, query);
  }

  /** Fixtures across the tournaments the caller organizes (admins see all). */
  async listMine(actor: AuthUser, query: ListFixturesQuery): Promise<PaginatedFixtures> {
    const isAdmin = actor.roles.includes('PLATFORM_ADMIN');
    const where: Prisma.FixtureWhereInput = {
      ...(isAdmin ? {} : { tournament: { organizerId: actor.sub } }),
      ...(query.tournamentId ? { tournamentId: query.tournamentId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.round ? { round: query.round } : {}),
    };
    return this.page(where, query);
  }

  // --- internals ---

  private async page(where: Prisma.FixtureWhereInput, query: ListFixturesQuery): Promise<PaginatedFixtures> {
    const [rows, total] = await this.deps.repo.list({
      where,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });
    return { items: rows.map(toPublicFixture), page: query.page, pageSize: query.pageSize, total };
  }

  private async requireFixture(id: string): Promise<FixtureWithRelations> {
    const f = await this.deps.repo.findById(id);
    if (!f) throw new NotFoundError('Fixture not found');
    return f;
  }

  private async requireTeamInTournament(teamId: string, tournamentId: string): Promise<PublicTeam> {
    const team = await this.deps.teams.getInternal(teamId); // 404 if missing
    if (team.tournamentId !== tournamentId) {
      throw new BadRequestError('That team is not part of this tournament');
    }
    return team;
  }

  private assertOwnsTournament(actor: AuthUser, tournament: PublicTournament): void {
    const isOwner = tournament.organizerId === actor.sub;
    const isAdmin = actor.roles.includes('PLATFORM_ADMIN');
    if (!isOwner && !isAdmin) {
      throw new ForbiddenError('You do not manage this tournament');
    }
  }

  private audit(actor: AuthUser, action: string, entityId: string, ctx: RequestContext): Promise<void> {
    return writeAudit(this.deps.prisma, {
      actorUserId: actor.sub,
      action,
      entityType: 'Fixture',
      entityId,
      ...ctx,
    });
  }

  /**
   * Notify the managers of the fixture's teams. `known` teams (loaded during the
   * request) are used directly; otherwise the managers are looked up by team id.
   */
  private async notifyTeams(
    known: (PublicTeam | null)[],
    fixture: FixtureWithRelations,
    event: string,
    detail?: FixtureWithRelations,
  ): Promise<void> {
    const managerIds = new Set<string>();
    for (const t of known) if (t) managerIds.add(t.managerId);

    // Fall back to resolving managers from the persisted team ids.
    for (const teamId of [fixture.homeTeamId, fixture.awayTeamId]) {
      if (!teamId) continue;
      if (known.some((t) => t?.id === teamId)) continue;
      const team = await this.deps.teams.getInternal(teamId).catch(() => null);
      if (team) managerIds.add(team.managerId);
    }

    const f = detail ?? fixture;
    const when = `${f.scheduledStart.toISOString()} – ${f.scheduledEnd.toISOString()}`;
    const title =
      event === 'scheduled'
        ? 'Match scheduled'
        : event === 'rescheduled'
          ? 'Match rescheduled'
          : `Match ${event}`;
    await Promise.all(
      [...managerIds].map((userId) =>
        this.deps.notifications.notify({
          userId,
          type: `fixture.${event}`,
          title,
          body: `A fixture for your team is ${event} (${when}).`,
          relatedType: 'Fixture',
          relatedId: f.id,
        }),
      ),
    );
  }
}
