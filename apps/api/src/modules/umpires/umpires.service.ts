import type { FastifyBaseLogger } from 'fastify';
import type { Prisma, PrismaClient } from '@prisma/client';
import type {
  ApplyToFixtureInput,
  AssignUmpireInput,
  ListAssignmentsQuery,
  PaginatedUmpireAssignments,
  PublicFixture,
  PublicUmpireAssignment,
} from '@nforce/shared';
import { ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors.js';
import { writeAudit } from '../audit/audit.service.js';
import type { AuthUser } from '../../plugins/auth.js';
import type { FixtureService } from '../fixtures/fixtures.service.js';
import type { TournamentService } from '../tournaments/tournaments.service.js';
import type { AuthService } from '../auth/auth.service.js';
import type { NotificationService } from '../notifications/notifications.service.js';
import type { AssignmentWithRelations, UmpireRepository } from './umpires.repository.js';
import { toPublicAssignment } from './umpires.mapper.js';

/** Request context threaded into services for auditing. */
export interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

export interface UmpireServiceDeps {
  repo: UmpireRepository;
  prisma: PrismaClient;
  log: FastifyBaseLogger;
  fixtures: FixtureService;
  tournaments: TournamentService;
  users: AuthService;
  notifications: NotificationService;
}

/**
 * Umpire assignments. Two entry points create a slot: an umpire *applies*
 * (→ APPLIED, pending organizer approval) or the organizer *assigns* an umpire
 * directly (→ ACCEPTED). The `no_double_booked_umpire` GiST exclusion (critical
 * constraint #2, raw SQL) is the DB backstop for overlapping ACCEPTED slots → 409.
 *
 * Also implements the fixture-sync port (`syncFixtureWindow` / `releaseFixture`)
 * that `FixtureService` calls when a fixture is rescheduled or cancelled.
 */
export class UmpireService {
  constructor(private readonly deps: UmpireServiceDeps) {}

  /** An umpire applies to officiate a fixture in a role slot → APPLIED. */
  async apply(actor: AuthUser, input: ApplyToFixtureInput, ctx: RequestContext): Promise<PublicUmpireAssignment> {
    const fixture = await this.requireSchedulableFixture(input.fixtureId);
    const entry = await this.claimSlot(fixture, input.role, actor.sub, 'APPLIED');

    await this.audit(actor, 'umpire.applied', entry.id, ctx);
    await this.notifyOrganizer(
      fixture,
      'umpire.applied',
      'Umpire application',
      `An umpire applied for the ${input.role} role.`,
      entry.id,
    );
    return toPublicAssignment(entry);
  }

  /** An organizer assigns a specific umpire to a fixture role → ACCEPTED. */
  async assign(actor: AuthUser, input: AssignUmpireInput, ctx: RequestContext): Promise<PublicUmpireAssignment> {
    const fixture = await this.requireSchedulableFixture(input.fixtureId);
    await this.assertOwnsFixtureTournament(actor, fixture);
    const umpire = await this.deps.users.me(input.umpireId); // 404 if the user doesn't exist

    const startTime = new Date(fixture.scheduledStart);
    const endTime = new Date(fixture.scheduledEnd);
    await this.assertNoOverlap(umpire.id, startTime, endTime);

    const entry = await this.claimSlot(fixture, input.role, umpire.id, 'ACCEPTED');
    await this.audit(actor, 'umpire.assigned', entry.id, ctx);
    await this.notifyUmpire(entry, 'assigned');
    return toPublicAssignment(entry);
  }

  /** The organizer accepts an umpire's application → ACCEPTED. */
  async accept(actor: AuthUser, id: string, ctx: RequestContext): Promise<PublicUmpireAssignment> {
    const entry = await this.requireAssignment(id);
    const fixture = await this.deps.fixtures.getPublic(entry.fixtureId);
    await this.assertOwnsFixtureTournament(actor, fixture);
    if (entry.status !== 'APPLIED') throw new ConflictError('Only an applied assignment can be accepted');

    await this.assertNoOverlap(entry.umpireId, entry.startTime, entry.endTime, entry.id);

    const updated = await this.deps.repo.updateStatus(id, 'ACCEPTED');
    await this.audit(actor, 'umpire.accepted', id, ctx);
    await this.notifyUmpire(updated, 'accepted');
    return toPublicAssignment(updated);
  }

  /** The organizer declines an umpire's application → DECLINED. */
  async decline(actor: AuthUser, id: string, ctx: RequestContext): Promise<PublicUmpireAssignment> {
    const entry = await this.requireAssignment(id);
    const fixture = await this.deps.fixtures.getPublic(entry.fixtureId);
    await this.assertOwnsFixtureTournament(actor, fixture);
    if (entry.status !== 'APPLIED') throw new ConflictError('Only an applied assignment can be declined');

    const updated = await this.deps.repo.updateStatus(id, 'DECLINED');
    await this.audit(actor, 'umpire.declined', id, ctx);
    await this.notifyUmpire(updated, 'declined');
    return toPublicAssignment(updated);
  }

  /** The umpire (or an admin) withdraws their applied/accepted assignment → WITHDRAWN. */
  async withdraw(actor: AuthUser, id: string, ctx: RequestContext): Promise<PublicUmpireAssignment> {
    const entry = await this.requireAssignment(id);
    const isUmpire = entry.umpireId === actor.sub;
    const isAdmin = actor.roles.includes('PLATFORM_ADMIN');
    if (!isUmpire && !isAdmin) throw new ForbiddenError('You can only withdraw your own assignment');
    if (entry.status !== 'APPLIED' && entry.status !== 'ACCEPTED') {
      throw new ConflictError('This assignment can no longer be withdrawn');
    }

    const updated = await this.deps.repo.updateStatus(id, 'WITHDRAWN');
    await this.audit(actor, 'umpire.withdrawn', id, ctx);
    // Let the organizer know the slot has opened back up.
    const fixture = await this.deps.fixtures.getPublic(entry.fixtureId).catch(() => null);
    if (fixture) {
      await this.notifyOrganizer(
        fixture,
        'umpire.withdrawn',
        'Umpire withdrew',
        `An umpire withdrew from the ${entry.role} role.`,
        entry.id,
      );
    }
    return toPublicAssignment(updated);
  }

  /** Detail — visible to the assigned umpire, the fixture's organizer, or an admin. */
  async getById(actor: AuthUser, id: string): Promise<PublicUmpireAssignment> {
    const entry = await this.requireAssignment(id);
    if (entry.umpireId !== actor.sub && !actor.roles.includes('PLATFORM_ADMIN')) {
      const fixture = await this.deps.fixtures.getPublic(entry.fixtureId);
      await this.assertOwnsFixtureTournament(actor, fixture);
    }
    return toPublicAssignment(entry);
  }

  /** The caller's own assignments (applications and confirmed slots) across fixtures. */
  async listMine(actor: AuthUser, query: ListAssignmentsQuery): Promise<PaginatedUmpireAssignments> {
    const where: Prisma.UmpireAssignmentWhereInput = {
      umpireId: actor.sub,
      ...(query.status ? { status: query.status } : {}),
      ...(query.fixtureId ? { fixtureId: query.fixtureId } : {}),
    };
    return this.page(where, query);
  }

  /** Assignments on a fixture — the organizer's (owner's) review queue. */
  async listForFixture(
    actor: AuthUser,
    fixtureId: string,
    query: ListAssignmentsQuery,
  ): Promise<PaginatedUmpireAssignments> {
    const fixture = await this.deps.fixtures.getPublic(fixtureId);
    await this.assertOwnsFixtureTournament(actor, fixture);
    const where: Prisma.UmpireAssignmentWhereInput = {
      fixtureId,
      ...(query.status ? { status: query.status } : {}),
    };
    return this.page(where, query);
  }

  // --- fixture-sync port (called by FixtureService) ---

  /** Keep denormalized windows aligned when a fixture is rescheduled. */
  async syncFixtureWindow(fixtureId: string, startTime: Date, endTime: Date): Promise<void> {
    const active = await this.deps.repo.findActiveByFixture(fixtureId);
    if (active.length === 0) return;
    // The GiST exclusion is the backstop if the move double-books an umpire → 409.
    await this.deps.repo.updateWindowForFixture(fixtureId, startTime, endTime);
    await Promise.all(
      active.map((a) =>
        this.deps.notifications.notify({
          userId: a.umpireId,
          type: 'umpire.rescheduled',
          title: 'Fixture rescheduled',
          body: `A fixture you are officiating was moved to ${startTime.toISOString()} – ${endTime.toISOString()}.`,
          relatedType: 'UmpireAssignment',
          relatedId: a.id,
        }),
      ),
    );
  }

  /** Free a fixture's live assignments (→ WITHDRAWN) when the fixture is cancelled. */
  async releaseFixture(fixtureId: string): Promise<void> {
    const active = await this.deps.repo.findActiveByFixture(fixtureId);
    if (active.length === 0) return;
    await this.deps.repo.releaseActiveForFixture(fixtureId);
    await Promise.all(
      active.map((a) =>
        this.deps.notifications.notify({
          userId: a.umpireId,
          type: 'umpire.released',
          title: 'Assignment cancelled',
          body: 'A fixture you were assigned to was cancelled, so your assignment was released.',
          relatedType: 'UmpireAssignment',
          relatedId: a.id,
        }),
      ),
    );
  }

  // --- internals ---

  private async page(
    where: Prisma.UmpireAssignmentWhereInput,
    query: ListAssignmentsQuery,
  ): Promise<PaginatedUmpireAssignments> {
    const [rows, total] = await this.deps.repo.list({
      where,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });
    return { items: rows.map(toPublicAssignment), page: query.page, pageSize: query.pageSize, total };
  }

  /**
   * Claim a fixture's role slot for an umpire, reusing a freed (DECLINED/WITHDRAWN)
   * row where one exists. A slot already APPLIED/ACCEPTED → 409; the
   * @@unique([fixtureId, role]) index is the DB backstop.
   */
  private async claimSlot(
    fixture: PublicFixture,
    role: ApplyToFixtureInput['role'],
    umpireId: string,
    status: 'APPLIED' | 'ACCEPTED',
  ): Promise<AssignmentWithRelations> {
    const startTime = new Date(fixture.scheduledStart);
    const endTime = new Date(fixture.scheduledEnd);
    const existing = await this.deps.repo.findByFixtureAndRole(fixture.id, role);
    if (existing && (existing.status === 'APPLIED' || existing.status === 'ACCEPTED')) {
      throw new ConflictError('That umpire role is already filled for this fixture');
    }
    return existing
      ? this.deps.repo.reassign(existing.id, { umpireId, status, startTime, endTime })
      : this.deps.repo.create({ fixtureId: fixture.id, umpireId, role, status, startTime, endTime });
  }

  private async requireAssignment(id: string): Promise<AssignmentWithRelations> {
    const a = await this.deps.repo.findById(id);
    if (!a) throw new NotFoundError('Assignment not found');
    return a;
  }

  private async requireSchedulableFixture(fixtureId: string): Promise<PublicFixture> {
    const fixture = await this.deps.fixtures.getPublic(fixtureId); // 404 if missing
    if (fixture.status !== 'SCHEDULED' && fixture.status !== 'POSTPONED') {
      throw new ConflictError('This fixture is not accepting umpires');
    }
    return fixture;
  }

  private async assertNoOverlap(umpireId: string, startTime: Date, endTime: Date, excludeId?: string): Promise<void> {
    const overlap = await this.deps.repo.findOverlappingAccepted(umpireId, startTime, endTime, excludeId);
    if (overlap) {
      throw new ConflictError('This umpire is already accepted for an overlapping fixture');
    }
  }

  private async assertOwnsFixtureTournament(actor: AuthUser, fixture: PublicFixture): Promise<void> {
    const tournament = await this.deps.tournaments.getById(fixture.tournamentId);
    const isOwner = tournament.organizerId === actor.sub;
    const isAdmin = actor.roles.includes('PLATFORM_ADMIN');
    if (!isOwner && !isAdmin) {
      throw new ForbiddenError('You do not manage this fixture');
    }
  }

  private audit(actor: AuthUser, action: string, entityId: string, ctx: RequestContext): Promise<void> {
    return writeAudit(this.deps.prisma, {
      actorUserId: actor.sub,
      action,
      entityType: 'UmpireAssignment',
      entityId,
      ...ctx,
    });
  }

  private async notifyOrganizer(
    fixture: PublicFixture,
    type: string,
    title: string,
    body: string,
    relatedId: string,
  ): Promise<void> {
    const tournament = await this.deps.tournaments.getById(fixture.tournamentId);
    await this.deps.notifications.notify({
      userId: tournament.organizerId,
      type,
      title,
      body: `${body} (${tournament.name})`,
      relatedType: 'UmpireAssignment',
      relatedId,
    });
  }

  private async notifyUmpire(
    entry: AssignmentWithRelations,
    outcome: 'assigned' | 'accepted' | 'declined',
  ): Promise<void> {
    const title =
      outcome === 'declined' ? 'Application not accepted' : outcome === 'assigned' ? 'Umpire assignment' : 'Application accepted';
    await this.deps.notifications.notify({
      userId: entry.umpireId,
      type: `umpire.${outcome}`,
      title,
      body: `Your ${entry.role} umpire slot was ${outcome}.`,
      relatedType: 'UmpireAssignment',
      relatedId: entry.id,
      email: {
        to: entry.umpire.email,
        html: `<p>Your <strong>${entry.role}</strong> umpire slot was ${outcome}.</p>`,
        text: `Your ${entry.role} umpire slot was ${outcome}.`,
      },
    });
  }
}
