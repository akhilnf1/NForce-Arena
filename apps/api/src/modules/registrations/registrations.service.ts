import type { FastifyBaseLogger } from 'fastify';
import type { Prisma, PrismaClient } from '@prisma/client';
import type {
  CreateRegistrationInput,
  ListRegistrationsQuery,
  PaginatedRegistrations,
  PublicRegistration,
  PublicTournament,
} from '@nforce/shared';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors.js';
import { writeAudit } from '../audit/audit.service.js';
import type { AuthUser } from '../../plugins/auth.js';
import type { TournamentService } from '../tournaments/tournaments.service.js';
import type { AuthService } from '../auth/auth.service.js';
import type { NotificationService } from '../notifications/notifications.service.js';
import type { RegistrationRepository } from './registrations.repository.js';
import { toPublicRegistration } from './registrations.mapper.js';

/** Request context threaded into services for auditing. */
export interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

export interface RegistrationServiceDeps {
  repo: RegistrationRepository;
  prisma: PrismaClient;
  log: FastifyBaseLogger;
  tournaments: TournamentService;
  users: AuthService;
  notifications: NotificationService;
  /** Injected clock so tests can control "now" for the registration window. */
  now?: () => Date;
}

export class RegistrationService {
  private readonly now: () => Date;
  constructor(private readonly deps: RegistrationServiceDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  /** A player registers themselves for a tournament (individually or with a team). */
  async register(actor: AuthUser, input: CreateRegistrationInput, ctx: RequestContext): Promise<PublicRegistration> {
    const tournament = await this.deps.tournaments.getById(input.tournamentId);

    if (tournament.status !== 'REGISTRATION_OPEN') {
      throw new ConflictError('Registration is not open for this tournament');
    }
    this.assertWithinWindow(tournament);
    await this.assertAgeEligible(actor.sub, tournament);

    const outstanding = await this.deps.repo.findOutstanding(tournament.id, actor.sub);
    if (outstanding) {
      throw new ConflictError('You already have a registration for this tournament');
    }

    const created = await this.deps.repo.create({
      tournamentId: tournament.id,
      playerId: actor.sub,
      teamId: input.teamId ?? null,
      status: 'PENDING',
    });

    await writeAudit(this.deps.prisma, {
      actorUserId: actor.sub,
      action: 'registration.created',
      entityType: 'Registration',
      entityId: created.id,
      ...ctx,
    });

    // Confirmation to the player; in-app heads-up to the organizer.
    await this.deps.notifications.notify({
      userId: actor.sub,
      type: 'registration.submitted',
      title: 'Registration submitted',
      body: `Your registration for "${tournament.name}" is pending organizer approval.`,
      relatedType: 'Registration',
      relatedId: created.id,
      email: {
        to: actor.email,
        html: `<p>Your registration for <strong>${tournament.name}</strong> has been received and is pending approval.</p>`,
        text: `Your registration for ${tournament.name} is pending approval.`,
      },
    });
    await this.deps.notifications.notify({
      userId: tournament.organizerId,
      type: 'registration.pending',
      title: 'New registration to review',
      body: `A player registered for "${tournament.name}".`,
      relatedType: 'Registration',
      relatedId: created.id,
    });

    return toPublicRegistration(created);
  }

  async approve(actor: AuthUser, id: string, ctx: RequestContext): Promise<PublicRegistration> {
    const { registration, tournament } = await this.loadManageable(actor, id);
    if (registration.status !== 'PENDING') {
      throw new ConflictError('Only pending registrations can be approved');
    }
    // The partial-unique index (one ACTIVE per player/tournament) is the backstop → 409.
    const updated = await this.deps.repo.updateStatus(id, 'ACTIVE');
    await this.audit(actor, 'registration.approved', id, ctx);
    await this.notifyPlayer(updated.playerId, updated.player.email, 'approved', tournament, id);
    return toPublicRegistration(updated);
  }

  async reject(actor: AuthUser, id: string, ctx: RequestContext): Promise<PublicRegistration> {
    const { registration, tournament } = await this.loadManageable(actor, id);
    if (registration.status !== 'PENDING') {
      throw new ConflictError('Only pending registrations can be rejected');
    }
    const updated = await this.deps.repo.updateStatus(id, 'REJECTED');
    await this.audit(actor, 'registration.rejected', id, ctx);
    await this.notifyPlayer(updated.playerId, updated.player.email, 'rejected', tournament, id);
    return toPublicRegistration(updated);
  }

  /** The registering player (or an admin) withdraws a pending/active registration. */
  async withdraw(actor: AuthUser, id: string, ctx: RequestContext): Promise<PublicRegistration> {
    const registration = await this.deps.repo.findById(id);
    if (!registration) throw new NotFoundError('Registration not found');

    const isOwner = registration.playerId === actor.sub;
    const isAdmin = actor.roles.includes('PLATFORM_ADMIN');
    if (!isOwner && !isAdmin) {
      throw new ForbiddenError('You can only withdraw your own registration');
    }
    if (registration.status !== 'PENDING' && registration.status !== 'ACTIVE') {
      throw new ConflictError('This registration cannot be withdrawn');
    }

    const updated = await this.deps.repo.updateStatus(id, 'WITHDRAWN');
    await this.audit(actor, 'registration.withdrawn', id, ctx);
    return toPublicRegistration(updated);
  }

  /** The caller's own registrations across all tournaments. */
  async listMine(actor: AuthUser, query: ListRegistrationsQuery): Promise<PaginatedRegistrations> {
    return this.page({ playerId: actor.sub, ...(query.status ? { status: query.status } : {}) }, query);
  }

  /** All registrations for a tournament the caller owns (or admin). */
  async listForTournament(
    actor: AuthUser,
    tournamentId: string,
    query: ListRegistrationsQuery,
  ): Promise<PaginatedRegistrations> {
    const tournament = await this.deps.tournaments.getById(tournamentId);
    this.assertOwnsTournament(actor, tournament);
    return this.page({ tournamentId, ...(query.status ? { status: query.status } : {}) }, query);
  }

  // --- internals ---

  private async page(
    where: Prisma.RegistrationWhereInput,
    query: ListRegistrationsQuery,
  ): Promise<PaginatedRegistrations> {
    const [rows, total] = await this.deps.repo.list({
      where,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });
    return { items: rows.map(toPublicRegistration), page: query.page, pageSize: query.pageSize, total };
  }

  private async loadManageable(actor: AuthUser, id: string) {
    const registration = await this.deps.repo.findById(id);
    if (!registration) throw new NotFoundError('Registration not found');
    const tournament = await this.deps.tournaments.getById(registration.tournamentId);
    this.assertOwnsTournament(actor, tournament);
    return { registration, tournament };
  }

  private assertOwnsTournament(actor: AuthUser, tournament: PublicTournament): void {
    const isOwner = tournament.organizerId === actor.sub;
    const isAdmin = actor.roles.includes('PLATFORM_ADMIN');
    if (!isOwner && !isAdmin) {
      throw new ForbiddenError('You do not manage this tournament');
    }
  }

  private assertWithinWindow(tournament: PublicTournament): void {
    const now = this.now();
    if (tournament.registrationOpensAt && now < new Date(tournament.registrationOpensAt)) {
      throw new ConflictError('Registration has not opened yet');
    }
    if (tournament.registrationClosesAt && now > new Date(tournament.registrationClosesAt)) {
      throw new ConflictError('Registration has closed');
    }
  }

  private async assertAgeEligible(playerId: string, tournament: PublicTournament): Promise<void> {
    if (tournament.minAge === null && tournament.maxAge === null) return;

    const player = await this.deps.users.me(playerId);
    if (!player.dateOfBirth) {
      throw new BadRequestError('Your date of birth is required to register for this tournament');
    }
    const age = ageOn(new Date(player.dateOfBirth), new Date(tournament.startDate));
    if (tournament.minAge !== null && age < tournament.minAge) {
      throw new BadRequestError(`Minimum age for this tournament is ${tournament.minAge}`);
    }
    if (tournament.maxAge !== null && age > tournament.maxAge) {
      throw new BadRequestError(`Maximum age for this tournament is ${tournament.maxAge}`);
    }
  }

  private audit(actor: AuthUser, action: string, id: string, ctx: RequestContext): Promise<void> {
    return writeAudit(this.deps.prisma, {
      actorUserId: actor.sub,
      action,
      entityType: 'Registration',
      entityId: id,
      ...ctx,
    });
  }

  private async notifyPlayer(
    playerId: string,
    email: string,
    outcome: 'approved' | 'rejected',
    tournament: PublicTournament,
    registrationId: string,
  ): Promise<void> {
    const approved = outcome === 'approved';
    await this.deps.notifications.notify({
      userId: playerId,
      type: `registration.${outcome}`,
      title: approved ? 'Registration approved' : 'Registration not accepted',
      body: `Your registration for "${tournament.name}" was ${outcome}.`,
      relatedType: 'Registration',
      relatedId: registrationId,
      email: {
        to: email,
        html: `<p>Your registration for <strong>${tournament.name}</strong> was ${outcome}.</p>`,
        text: `Your registration for ${tournament.name} was ${outcome}.`,
      },
    });
  }
}

/** Whole-year age of someone born on `dob`, evaluated as-of the date `on`. */
function ageOn(dob: Date, on: Date): number {
  let age = on.getFullYear() - dob.getFullYear();
  const monthDiff = on.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && on.getDate() < dob.getDate())) age--;
  return age;
}
