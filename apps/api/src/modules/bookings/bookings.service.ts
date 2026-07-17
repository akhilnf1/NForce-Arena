import type { FastifyBaseLogger } from 'fastify';
import type { Prisma, PrismaClient } from '@prisma/client';
import type {
  CreateBookingInput,
  ListBookingsQuery,
  PaginatedBookings,
  PublicBooking,
  PublicTournament,
} from '@nforce/shared';
import { ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors.js';
import { writeAudit } from '../audit/audit.service.js';
import type { AuthUser } from '../../plugins/auth.js';
import type { GroundService } from '../grounds/grounds.service.js';
import type { TournamentService } from '../tournaments/tournaments.service.js';
import type { NotificationService } from '../notifications/notifications.service.js';
import type { BookingRepository, BookingWithRelations } from './bookings.repository.js';
import { toPublicBooking } from './bookings.mapper.js';

/** Request context threaded into services for auditing. */
export interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

export interface BookingServiceDeps {
  repo: BookingRepository;
  prisma: PrismaClient;
  log: FastifyBaseLogger;
  grounds: GroundService;
  tournaments: TournamentService;
  notifications: NotificationService;
}

export class BookingService {
  constructor(private readonly deps: BookingServiceDeps) {}

  /**
   * An organizer requests a time slot on a ground → REQUESTED. Overlapping
   * REQUESTED slots are allowed; conflicts are only decided at confirm time.
   */
  async request(actor: AuthUser, input: CreateBookingInput, ctx: RequestContext): Promise<PublicBooking> {
    const ground = await this.deps.grounds.getById(input.groundId);
    if (ground.status !== 'ACTIVE') {
      throw new ConflictError('This ground is not accepting bookings');
    }

    if (input.tournamentId) {
      const tournament = await this.deps.tournaments.getById(input.tournamentId);
      this.assertOwnsTournament(actor, tournament);
    }

    const created = await this.deps.repo.create({
      groundId: ground.id,
      tournamentId: input.tournamentId ?? null,
      requestedById: actor.sub,
      startTime: input.startTime,
      endTime: input.endTime,
      status: 'REQUESTED',
    });

    await this.audit(actor, 'booking.requested', created.id, ctx);

    // Heads-up to the ground owner that a slot has been requested.
    await this.deps.notifications.notify({
      userId: ground.ownerId,
      type: 'booking.requested',
      title: 'New booking request',
      body: `A booking was requested for "${ground.name}" from ${created.startTime.toISOString()} to ${created.endTime.toISOString()}.`,
      relatedType: 'GroundBooking',
      relatedId: created.id,
      email: {
        to: ground.owner.email,
        html: `<p>A booking was requested for <strong>${ground.name}</strong> from ${created.startTime.toISOString()} to ${created.endTime.toISOString()}.</p>`,
        text: `A booking was requested for ${ground.name} (${created.startTime.toISOString()} – ${created.endTime.toISOString()}).`,
      },
    });

    return toPublicBooking(created);
  }

  /** The ground owner (or admin) confirms a requested booking → CONFIRMED. */
  async confirm(actor: AuthUser, id: string, ctx: RequestContext): Promise<PublicBooking> {
    const booking = await this.requireBooking(id);
    this.assertGroundOwner(actor, booking);
    if (booking.status !== 'REQUESTED') {
      throw new ConflictError('Only requested bookings can be confirmed');
    }

    // Service-level guard; the GiST exclusion constraint is the DB backstop → 409.
    const overlap = await this.deps.repo.findOverlappingConfirmed(
      booking.groundId,
      booking.startTime,
      booking.endTime,
      booking.id,
    );
    if (overlap) {
      throw new ConflictError('This slot overlaps an existing confirmed booking');
    }

    const updated = await this.deps.repo.updateStatus(id, 'CONFIRMED');
    await this.audit(actor, 'booking.confirmed', id, ctx);
    await this.notifyRequester(updated, 'confirmed');
    return toPublicBooking(updated);
  }

  /** The ground owner (or admin) rejects a requested booking → REJECTED. */
  async reject(actor: AuthUser, id: string, ctx: RequestContext): Promise<PublicBooking> {
    const booking = await this.requireBooking(id);
    this.assertGroundOwner(actor, booking);
    if (booking.status !== 'REQUESTED') {
      throw new ConflictError('Only requested bookings can be rejected');
    }

    const updated = await this.deps.repo.updateStatus(id, 'REJECTED');
    await this.audit(actor, 'booking.rejected', id, ctx);
    await this.notifyRequester(updated, 'rejected');
    return toPublicBooking(updated);
  }

  /** The requester (or admin) cancels a requested/confirmed booking → CANCELLED. */
  async cancel(actor: AuthUser, id: string, ctx: RequestContext): Promise<PublicBooking> {
    const booking = await this.requireBooking(id);
    const isRequester = booking.requestedById === actor.sub;
    const isAdmin = actor.roles.includes('PLATFORM_ADMIN');
    if (!isRequester && !isAdmin) {
      throw new ForbiddenError('You can only cancel your own booking');
    }
    if (booking.status !== 'REQUESTED' && booking.status !== 'CONFIRMED') {
      throw new ConflictError('This booking cannot be cancelled');
    }

    const updated = await this.deps.repo.updateStatus(id, 'CANCELLED');
    await this.audit(actor, 'booking.cancelled', id, ctx);
    // Let the ground owner know a (possibly confirmed) slot has freed up.
    await this.deps.notifications.notify({
      userId: updated.ground.ownerId,
      type: 'booking.cancelled',
      title: 'Booking cancelled',
      body: `A booking for "${updated.ground.name}" was cancelled.`,
      relatedType: 'GroundBooking',
      relatedId: updated.id,
    });
    return toPublicBooking(updated);
  }

  // --- cross-module (used by the fixtures service) ---

  /**
   * Dedicate a CONFIRMED booking to a fixture and align its reserved window to
   * the fixture's schedule. Only the requester (or an admin) may commit their own
   * booking. The overlap guard + GiST exclusion constraint are the backstops → 409.
   */
  async attachToFixture(
    actor: AuthUser,
    bookingId: string,
    fixtureId: string,
    startTime: Date,
    endTime: Date,
    ctx: RequestContext,
  ): Promise<PublicBooking> {
    const booking = await this.requireBooking(bookingId);
    const isRequester = booking.requestedById === actor.sub;
    const isAdmin = actor.roles.includes('PLATFORM_ADMIN');
    if (!isRequester && !isAdmin) {
      throw new ForbiddenError('You can only use your own booking for a fixture');
    }
    if (booking.status !== 'CONFIRMED') {
      throw new ConflictError('Only a confirmed booking can host a fixture');
    }
    if (booking.fixtureId && booking.fixtureId !== fixtureId) {
      throw new ConflictError('This booking already hosts another fixture');
    }
    const overlap = await this.deps.repo.findOverlappingConfirmed(booking.groundId, startTime, endTime, booking.id);
    if (overlap) {
      throw new ConflictError('The fixture window overlaps another confirmed booking on this ground');
    }

    const updated = await this.deps.repo.linkFixture(bookingId, fixtureId, startTime, endTime);
    await this.audit(actor, 'booking.linked', bookingId, ctx);
    return toPublicBooking(updated);
  }

  /** Keep a linked booking's window in sync when its fixture is rescheduled. */
  async syncFixtureWindow(bookingId: string, startTime: Date, endTime: Date): Promise<void> {
    const booking = await this.requireBooking(bookingId);
    const overlap = await this.deps.repo.findOverlappingConfirmed(booking.groundId, startTime, endTime, booking.id);
    if (overlap) {
      throw new ConflictError('The new fixture window overlaps another confirmed booking on this ground');
    }
    await this.deps.repo.updateWindow(bookingId, startTime, endTime);
  }

  /** Release a booking from its fixture (on fixture cancel/delete). Best-effort. */
  async detachFixture(bookingId: string): Promise<void> {
    const booking = await this.deps.repo.findById(bookingId);
    if (booking) await this.deps.repo.clearFixture(bookingId);
  }

  /** Detail — visible to the requester, the ground owner, or an admin. */
  async getById(actor: AuthUser, id: string): Promise<PublicBooking> {
    const booking = await this.requireBooking(id);
    const isRequester = booking.requestedById === actor.sub;
    const isOwner = booking.ground.ownerId === actor.sub;
    const isAdmin = actor.roles.includes('PLATFORM_ADMIN');
    if (!isRequester && !isOwner && !isAdmin) {
      throw new ForbiddenError('You do not have access to this booking');
    }
    return toPublicBooking(booking);
  }

  /** The caller's own booking requests across all grounds. */
  async listMine(actor: AuthUser, query: ListBookingsQuery): Promise<PaginatedBookings> {
    const where: Prisma.GroundBookingWhereInput = {
      requestedById: actor.sub,
      ...(query.status ? { status: query.status } : {}),
      ...(query.groundId ? { groundId: query.groundId } : {}),
    };
    return this.page(where, query);
  }

  /** Bookings on grounds the caller owns (admins see all) — the owner review queue. */
  async listIncoming(actor: AuthUser, query: ListBookingsQuery): Promise<PaginatedBookings> {
    const isAdmin = actor.roles.includes('PLATFORM_ADMIN');
    const where: Prisma.GroundBookingWhereInput = {
      ...(isAdmin ? {} : { ground: { ownerId: actor.sub } }),
      ...(query.status ? { status: query.status } : {}),
      ...(query.groundId ? { groundId: query.groundId } : {}),
    };
    return this.page(where, query);
  }

  // --- internals ---

  private async page(where: Prisma.GroundBookingWhereInput, query: ListBookingsQuery): Promise<PaginatedBookings> {
    const [rows, total] = await this.deps.repo.list({
      where,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });
    return { items: rows.map(toPublicBooking), page: query.page, pageSize: query.pageSize, total };
  }

  private async requireBooking(id: string): Promise<BookingWithRelations> {
    const b = await this.deps.repo.findById(id);
    if (!b) throw new NotFoundError('Booking not found');
    return b;
  }

  private assertGroundOwner(actor: AuthUser, booking: BookingWithRelations): void {
    const isOwner = booking.ground.ownerId === actor.sub;
    const isAdmin = actor.roles.includes('PLATFORM_ADMIN');
    if (!isOwner && !isAdmin) {
      throw new ForbiddenError('You do not manage this ground');
    }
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
      entityType: 'GroundBooking',
      entityId,
      ...ctx,
    });
  }

  private async notifyRequester(booking: BookingWithRelations, outcome: 'confirmed' | 'rejected'): Promise<void> {
    await this.deps.notifications.notify({
      userId: booking.requestedById,
      type: `booking.${outcome}`,
      title: outcome === 'confirmed' ? 'Booking confirmed' : 'Booking not accepted',
      body: `Your booking for "${booking.ground.name}" was ${outcome}.`,
      relatedType: 'GroundBooking',
      relatedId: booking.id,
      email: {
        to: booking.requestedBy.email,
        html: `<p>Your booking for <strong>${booking.ground.name}</strong> was ${outcome}.</p>`,
        text: `Your booking for ${booking.ground.name} was ${outcome}.`,
      },
    });
  }
}
