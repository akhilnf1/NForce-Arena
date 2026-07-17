import { describe, it, expect, vi } from 'vitest';
import type { PrismaClient, BookingStatus } from '@prisma/client';
import type { PublicGround, PublicTournament } from '@nforce/shared';
import { BookingService } from '../src/modules/bookings/bookings.service.js';
import type {
  BookingRepository,
  BookingWithRelations,
  ListArgs,
} from '../src/modules/bookings/bookings.repository.js';
import type { GroundService } from '../src/modules/grounds/grounds.service.js';
import type { TournamentService } from '../src/modules/tournaments/tournaments.service.js';
import type { NotificationService } from '../src/modules/notifications/notifications.service.js';
import type { AuthUser } from '../src/plugins/auth.js';

// --- fixtures --------------------------------------------------------------

function makeGround(p: Partial<PublicGround> = {}): PublicGround {
  const ownerId = p.ownerId ?? 'own1';
  return {
    id: p.id ?? 'grd1',
    ownerId,
    name: p.name ?? 'The Oval',
    address: null,
    capacity: null,
    pitchType: null,
    status: p.status ?? 'ACTIVE',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    owner: { id: ownerId, firstName: 'Olive', lastName: 'Owner', email: `${ownerId}@e.com` },
  };
}

function makeTournament(p: Partial<PublicTournament> = {}): PublicTournament {
  return {
    id: p.id ?? 'trn1',
    name: p.name ?? 'Summer Cup',
    description: null,
    organizerId: p.organizerId ?? 'org1',
    format: 'LEAGUE',
    status: p.status ?? 'IN_PROGRESS',
    startDate: '2026-06-01T00:00:00.000Z',
    endDate: '2026-06-30T00:00:00.000Z',
    registrationOpensAt: null,
    registrationClosesAt: null,
    minAge: null,
    maxAge: null,
    maxTeams: null,
    location: null,
    pointsWin: 2,
    pointsTie: 1,
    pointsNoResult: 1,
    pointsLoss: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const slot = (fromHour: number, toHour: number) => ({
  startTime: new Date(`2026-05-10T${String(fromHour).padStart(2, '0')}:00:00Z`),
  endTime: new Date(`2026-05-10T${String(toHour).padStart(2, '0')}:00:00Z`),
});

// --- fake repository -------------------------------------------------------

class FakeRepo {
  rows = new Map<string, BookingWithRelations>();
  private seq = 0;

  constructor(private readonly groundsById: Record<string, PublicGround>) {}

  async create(data: {
    groundId: string;
    tournamentId: string | null;
    requestedById: string;
    startTime: Date;
    endTime: Date;
    status: BookingStatus;
  }): Promise<BookingWithRelations> {
    const id = `bkg_${++this.seq}`;
    const now = new Date('2026-05-01T00:00:00Z');
    const g = this.groundsById[data.groundId];
    const row = {
      id,
      groundId: data.groundId,
      tournamentId: data.tournamentId,
      fixtureId: null,
      requestedById: data.requestedById,
      startTime: data.startTime,
      endTime: data.endTime,
      status: data.status,
      createdAt: now,
      updatedAt: now,
      ground: { id: g.id, name: g.name, ownerId: g.ownerId },
      requestedBy: { id: data.requestedById, firstName: 'Ora', lastName: 'Organizer', email: `${data.requestedById}@e.com` },
    } as unknown as BookingWithRelations;
    this.rows.set(id, row);
    return row;
  }

  async findById(id: string) {
    return this.rows.get(id) ?? null;
  }

  async updateStatus(id: string, status: BookingStatus) {
    const next = { ...this.rows.get(id)!, status, updatedAt: new Date() } as BookingWithRelations;
    this.rows.set(id, next);
    return next;
  }

  async findOverlappingConfirmed(groundId: string, startTime: Date, endTime: Date, excludeId?: string) {
    return (
      [...this.rows.values()].find(
        (r) =>
          r.groundId === groundId &&
          r.status === 'CONFIRMED' &&
          r.startTime < endTime &&
          r.endTime > startTime &&
          r.id !== excludeId,
      ) ?? null
    );
  }

  async list({ where, skip, take }: ListArgs): Promise<[BookingWithRelations[], number]> {
    const w = where as Record<string, unknown> & { ground?: { ownerId?: string } };
    const all = [...this.rows.values()].filter((r) => {
      if (w.requestedById && r.requestedById !== w.requestedById) return false;
      if (w.groundId && r.groundId !== w.groundId) return false;
      if (w.status && r.status !== w.status) return false;
      if (w.ground?.ownerId && r.ground.ownerId !== w.ground.ownerId) return false;
      return true;
    });
    return [all.slice(skip, skip + take), all.length];
  }
}

function buildService(opts: { grounds?: PublicGround[]; tournament?: PublicTournament } = {}) {
  const grounds = opts.grounds ?? [makeGround()];
  const groundsById = Object.fromEntries(grounds.map((g) => [g.id, g]));
  const repo = new FakeRepo(groundsById);
  const prisma = { auditLog: { create: vi.fn(async () => ({})) } } as unknown as PrismaClient;
  const notify = vi.fn(async () => ({}));
  const tournament = opts.tournament ?? makeTournament();

  const service = new BookingService({
    repo: repo as unknown as BookingRepository,
    prisma,
    log: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } as never,
    grounds: { getById: vi.fn(async (id: string) => groundsById[id]) } as unknown as GroundService,
    tournaments: { getById: vi.fn(async () => tournament) } as unknown as TournamentService,
    notifications: { notify } as unknown as NotificationService,
  });
  return { service, repo, notify };
}

const organizer: AuthUser = { sub: 'org1', email: 'org1@e.com', roles: ['ORGANIZER'] };
const otherOrg: AuthUser = { sub: 'org2', email: 'org2@e.com', roles: ['ORGANIZER'] };
const owner: AuthUser = { sub: 'own1', email: 'own1@e.com', roles: ['GROUND_OWNER'] };
const otherOwner: AuthUser = { sub: 'own2', email: 'own2@e.com', roles: ['GROUND_OWNER'] };
const admin: AuthUser = { sub: 'admin1', email: 'a@e.com', roles: ['PLATFORM_ADMIN'] };
const ctx = { ipAddress: '127.0.0.1', userAgent: 'test' };

// --- tests -----------------------------------------------------------------

describe('BookingService', () => {
  it('requests a REQUESTED booking and notifies the ground owner', async () => {
    const h = buildService();
    const b = await h.service.request(organizer, { groundId: 'grd1', ...slot(9, 11) }, ctx);
    expect(b.status).toBe('REQUESTED');
    expect(b.groundId).toBe('grd1');
    expect(b.requestedById).toBe('org1');
    expect(h.notify).toHaveBeenCalledTimes(1);
  });

  it('refuses a booking request against an INACTIVE ground (409)', async () => {
    const h = buildService({ grounds: [makeGround({ status: 'INACTIVE' })] });
    await expect(h.service.request(organizer, { groundId: 'grd1', ...slot(9, 11) }, ctx)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('validates the optional tournament link and blocks a non-owning organizer (403)', async () => {
    const h = buildService({ tournament: makeTournament({ organizerId: 'org1' }) });
    await expect(
      h.service.request(otherOrg, { groundId: 'grd1', tournamentId: 'trn1', ...slot(9, 11) }, ctx),
    ).rejects.toMatchObject({ statusCode: 403 });
    // the owning organizer succeeds
    const b = await h.service.request(organizer, { groundId: 'grd1', tournamentId: 'trn1', ...slot(9, 11) }, ctx);
    expect(b.tournamentId).toBe('trn1');
  });

  it('lets the ground owner confirm a requested booking', async () => {
    const h = buildService();
    const b = await h.service.request(organizer, { groundId: 'grd1', ...slot(9, 11) }, ctx);
    const confirmed = await h.service.confirm(owner, b.id, ctx);
    expect(confirmed.status).toBe('CONFIRMED');
  });

  it('blocks a non-owner from confirming (403), but an admin can', async () => {
    const h = buildService();
    const b = await h.service.request(organizer, { groundId: 'grd1', ...slot(9, 11) }, ctx);
    await expect(h.service.confirm(otherOwner, b.id, ctx)).rejects.toMatchObject({ statusCode: 403 });
    const confirmed = await h.service.confirm(admin, b.id, ctx);
    expect(confirmed.status).toBe('CONFIRMED');
  });

  it('cannot confirm a booking that is not requested (409)', async () => {
    const h = buildService();
    const b = await h.service.request(organizer, { groundId: 'grd1', ...slot(9, 11) }, ctx);
    await h.service.confirm(owner, b.id, ctx);
    await expect(h.service.confirm(owner, b.id, ctx)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('rejects confirming a slot that overlaps an existing confirmed booking (409)', async () => {
    const h = buildService();
    const first = await h.service.request(organizer, { groundId: 'grd1', ...slot(9, 11) }, ctx);
    const second = await h.service.request(organizer, { groundId: 'grd1', ...slot(10, 12) }, ctx);
    await h.service.confirm(owner, first.id, ctx);
    await expect(h.service.confirm(owner, second.id, ctx)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('allows confirming a non-overlapping (adjacent) slot on the same ground', async () => {
    const h = buildService();
    const first = await h.service.request(organizer, { groundId: 'grd1', ...slot(9, 11) }, ctx);
    const second = await h.service.request(organizer, { groundId: 'grd1', ...slot(11, 13) }, ctx);
    await h.service.confirm(owner, first.id, ctx);
    const confirmed = await h.service.confirm(owner, second.id, ctx);
    expect(confirmed.status).toBe('CONFIRMED');
  });

  it('lets the ground owner reject a requested booking and notifies the requester', async () => {
    const h = buildService();
    const b = await h.service.request(organizer, { groundId: 'grd1', ...slot(9, 11) }, ctx);
    h.notify.mockClear();
    const rejected = await h.service.reject(owner, b.id, ctx);
    expect(rejected.status).toBe('REJECTED');
    expect(h.notify).toHaveBeenCalledTimes(1);
  });

  it('lets the requester cancel but blocks another user (403)', async () => {
    const h = buildService();
    const b = await h.service.request(organizer, { groundId: 'grd1', ...slot(9, 11) }, ctx);
    await expect(h.service.cancel(otherOrg, b.id, ctx)).rejects.toMatchObject({ statusCode: 403 });
    const cancelled = await h.service.cancel(organizer, b.id, ctx);
    expect(cancelled.status).toBe('CANCELLED');
  });

  it('cannot cancel a booking that is already rejected (409)', async () => {
    const h = buildService();
    const b = await h.service.request(organizer, { groundId: 'grd1', ...slot(9, 11) }, ctx);
    await h.service.reject(owner, b.id, ctx);
    await expect(h.service.cancel(organizer, b.id, ctx)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('exposes detail to the requester, ground owner, and admin, but not a stranger (403)', async () => {
    const h = buildService();
    const b = await h.service.request(organizer, { groundId: 'grd1', ...slot(9, 11) }, ctx);
    expect((await h.service.getById(organizer, b.id)).id).toBe(b.id);
    expect((await h.service.getById(owner, b.id)).id).toBe(b.id);
    expect((await h.service.getById(admin, b.id)).id).toBe(b.id);
    await expect(h.service.getById(otherOrg, b.id)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('lists the caller’s own booking requests', async () => {
    const h = buildService();
    await h.service.request(organizer, { groundId: 'grd1', ...slot(9, 11) }, ctx);
    await h.service.request(organizer, { groundId: 'grd1', ...slot(12, 14) }, ctx);
    const mine = await h.service.listMine(organizer, { page: 1, pageSize: 20 });
    expect(mine.total).toBe(2);
  });

  it('lists incoming bookings scoped to the owner’s grounds (admin sees all)', async () => {
    const h = buildService({ grounds: [makeGround({ id: 'grd1', ownerId: 'own1' }), makeGround({ id: 'grd2', ownerId: 'own2' })] });
    await h.service.request(organizer, { groundId: 'grd1', ...slot(9, 11) }, ctx);
    await h.service.request(organizer, { groundId: 'grd2', ...slot(9, 11) }, ctx);

    const forOwner1 = await h.service.listIncoming(owner, { page: 1, pageSize: 20 });
    expect(forOwner1.total).toBe(1);
    expect(forOwner1.items[0].groundId).toBe('grd1');

    const forOwner2 = await h.service.listIncoming(otherOwner, { page: 1, pageSize: 20 });
    expect(forOwner2.total).toBe(1);
    expect(forOwner2.items[0].groundId).toBe('grd2');

    const forAdmin = await h.service.listIncoming(admin, { page: 1, pageSize: 20 });
    expect(forAdmin.total).toBe(2);
  });
});
