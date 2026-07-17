import { describe, it, expect, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { PublicFixture, PublicTournament, PublicUser } from '@nforce/shared';
import { UmpireService } from '../src/modules/umpires/umpires.service.js';
import type {
  AssignmentWithRelations,
  ListArgs,
  UmpireRepository,
} from '../src/modules/umpires/umpires.repository.js';
import type { FixtureService } from '../src/modules/fixtures/fixtures.service.js';
import type { TournamentService } from '../src/modules/tournaments/tournaments.service.js';
import type { AuthService } from '../src/modules/auth/auth.service.js';
import type { NotificationService } from '../src/modules/notifications/notifications.service.js';
import { NotFoundError } from '../src/lib/errors.js';
import type { AuthUser } from '../src/plugins/auth.js';

// --- fixtures --------------------------------------------------------------

function makeFixture(p: Partial<PublicFixture> = {}): PublicFixture {
  return {
    id: p.id ?? 'fx1',
    tournamentId: p.tournamentId ?? 'trn1',
    homeTeamId: null,
    awayTeamId: null,
    groundId: null,
    round: p.round ?? null,
    matchNumber: null,
    scheduledStart: p.scheduledStart ?? '2026-06-10T09:00:00.000Z',
    scheduledEnd: p.scheduledEnd ?? '2026-06-10T12:00:00.000Z',
    status: p.status ?? 'SCHEDULED',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    homeTeam: null,
    awayTeam: null,
    ground: null,
    booking: null,
  };
}

function makeTournament(id = 'trn1', organizerId = 'org1'): PublicTournament {
  return {
    id,
    name: 'Summer Cup',
    description: null,
    organizerId,
    format: 'LEAGUE',
    status: 'IN_PROGRESS',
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

function makeUser(id: string): PublicUser {
  return {
    id,
    email: `${id}@e.com`,
    firstName: 'Uma',
    lastName: 'Umpire',
    phone: null,
    dateOfBirth: null,
    emailVerified: true,
    roles: ['UMPIRE'],
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

// --- fake repository -------------------------------------------------------

type Status = AssignmentWithRelations['status'];

class FakeRepo {
  rows = new Map<string, AssignmentWithRelations>();
  private seq = 0;

  async create(data: {
    fixtureId: string;
    umpireId: string;
    role: AssignmentWithRelations['role'];
    status: Status;
    startTime: Date;
    endTime: Date;
  }): Promise<AssignmentWithRelations> {
    const id = `ua_${++this.seq}`;
    const now = new Date('2026-05-01T00:00:00Z');
    const row = {
      id,
      fixtureId: data.fixtureId,
      umpireId: data.umpireId,
      role: data.role,
      status: data.status,
      startTime: data.startTime,
      endTime: data.endTime,
      createdAt: now,
      updatedAt: now,
      umpire: { id: data.umpireId, firstName: 'Uma', lastName: 'Umpire', email: `${data.umpireId}@e.com` },
      fixture: {
        id: data.fixtureId,
        tournamentId: 'trn1',
        round: null,
        scheduledStart: data.startTime,
        scheduledEnd: data.endTime,
        status: 'SCHEDULED',
      },
    } as unknown as AssignmentWithRelations;
    this.rows.set(id, row);
    return row;
  }

  async findById(id: string) {
    return this.rows.get(id) ?? null;
  }

  async findByFixtureAndRole(fixtureId: string, role: AssignmentWithRelations['role']) {
    return [...this.rows.values()].find((r) => r.fixtureId === fixtureId && r.role === role) ?? null;
  }

  async updateStatus(id: string, status: Status) {
    const next = { ...this.rows.get(id)!, status, updatedAt: new Date() } as AssignmentWithRelations;
    this.rows.set(id, next);
    return next;
  }

  async reassign(id: string, data: { umpireId: string; status: Status; startTime: Date; endTime: Date }) {
    const prev = this.rows.get(id)!;
    const next = {
      ...prev,
      ...data,
      umpire: { id: data.umpireId, firstName: 'Uma', lastName: 'Umpire', email: `${data.umpireId}@e.com` },
      updatedAt: new Date(),
    } as AssignmentWithRelations;
    this.rows.set(id, next);
    return next;
  }

  async findOverlappingAccepted(umpireId: string, startTime: Date, endTime: Date, excludeId?: string) {
    return (
      [...this.rows.values()].find(
        (r) =>
          r.umpireId === umpireId &&
          r.status === 'ACCEPTED' &&
          r.startTime < endTime &&
          r.endTime > startTime &&
          r.id !== excludeId,
      ) ?? null
    );
  }

  async findActiveByFixture(fixtureId: string) {
    return [...this.rows.values()].filter(
      (r) => r.fixtureId === fixtureId && (r.status === 'APPLIED' || r.status === 'ACCEPTED'),
    );
  }

  async updateWindowForFixture(fixtureId: string, startTime: Date, endTime: Date) {
    let count = 0;
    for (const r of this.rows.values()) {
      if (r.fixtureId === fixtureId && (r.status === 'APPLIED' || r.status === 'ACCEPTED')) {
        r.startTime = startTime;
        r.endTime = endTime;
        count++;
      }
    }
    return { count };
  }

  async releaseActiveForFixture(fixtureId: string) {
    let count = 0;
    for (const r of this.rows.values()) {
      if (r.fixtureId === fixtureId && (r.status === 'APPLIED' || r.status === 'ACCEPTED')) {
        r.status = 'WITHDRAWN';
        count++;
      }
    }
    return { count };
  }

  async list({ where, skip, take }: ListArgs): Promise<[AssignmentWithRelations[], number]> {
    const w = where as Record<string, unknown>;
    const all = [...this.rows.values()].filter((r) => {
      if (w.umpireId && r.umpireId !== w.umpireId) return false;
      if (w.fixtureId && r.fixtureId !== w.fixtureId) return false;
      if (w.status && r.status !== w.status) return false;
      return true;
    });
    return [all.slice(skip, skip + take), all.length];
  }
}

function buildService(opts: { fixture?: PublicFixture; organizerId?: string } = {}) {
  const repo = new FakeRepo();
  const prisma = { auditLog: { create: vi.fn(async () => ({})) } } as unknown as PrismaClient;
  const notify = vi.fn(async () => ({}));
  const fixture = opts.fixture ?? makeFixture();

  const fixtures = {
    getPublic: vi.fn(async (id: string) => ({ ...fixture, id })),
  } as unknown as FixtureService;
  const tournaments = {
    getById: vi.fn(async (id: string) => makeTournament(id, opts.organizerId ?? 'org1')),
  } as unknown as TournamentService;
  const users = {
    me: vi.fn(async (id: string): Promise<PublicUser> => {
      if (id === 'ghost') throw new NotFoundError('User not found');
      return makeUser(id);
    }),
  } as unknown as AuthService;

  const service = new UmpireService({
    repo: repo as unknown as UmpireRepository,
    prisma,
    log: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } as never,
    fixtures,
    tournaments,
    users,
    notifications: { notify } as unknown as NotificationService,
  });
  return { service, repo, notify, fixtures };
}

const umpire: AuthUser = { sub: 'ump1', email: 'ump1@e.com', roles: ['UMPIRE'] };
const otherUmpire: AuthUser = { sub: 'ump2', email: 'ump2@e.com', roles: ['UMPIRE'] };
const organizer: AuthUser = { sub: 'org1', email: 'org1@e.com', roles: ['ORGANIZER'] };
const otherOrg: AuthUser = { sub: 'org2', email: 'org2@e.com', roles: ['ORGANIZER'] };
const admin: AuthUser = { sub: 'admin1', email: 'a@e.com', roles: ['PLATFORM_ADMIN'] };
const ctx = { ipAddress: '127.0.0.1', userAgent: 'test' };

// --- tests -----------------------------------------------------------------

describe('UmpireService', () => {
  it('lets an umpire apply to a fixture role (APPLIED) and notifies the organizer', async () => {
    const h = buildService();
    const a = await h.service.apply(umpire, { fixtureId: 'fx1', role: 'MAIN' }, ctx);
    expect(a.status).toBe('APPLIED');
    expect(a.umpireId).toBe('ump1');
    expect(a.role).toBe('MAIN');
    expect(h.notify).toHaveBeenCalledTimes(1);
  });

  it('refuses applying to a non-schedulable fixture (409)', async () => {
    const h = buildService({ fixture: makeFixture({ status: 'COMPLETED' }) });
    await expect(h.service.apply(umpire, { fixtureId: 'fx1', role: 'MAIN' }, ctx)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('rejects a second applicant for an already-filled role slot (409)', async () => {
    const h = buildService();
    await h.service.apply(umpire, { fixtureId: 'fx1', role: 'MAIN' }, ctx);
    await expect(h.service.apply(otherUmpire, { fixtureId: 'fx1', role: 'MAIN' }, ctx)).rejects.toMatchObject({
      statusCode: 409,
    });
    // a different role slot is fine
    const sq = await h.service.apply(otherUmpire, { fixtureId: 'fx1', role: 'SQUARE_LEG' }, ctx);
    expect(sq.status).toBe('APPLIED');
  });

  it('reuses a declined slot row for a fresh application', async () => {
    const h = buildService();
    const a = await h.service.apply(umpire, { fixtureId: 'fx1', role: 'MAIN' }, ctx);
    await h.service.decline(organizer, a.id, ctx);
    const b = await h.service.apply(otherUmpire, { fixtureId: 'fx1', role: 'MAIN' }, ctx);
    expect(b.id).toBe(a.id); // same slot row reused
    expect(b.status).toBe('APPLIED');
    expect(b.umpireId).toBe('ump2');
  });

  it('lets the organizer accept an application (ACCEPTED); blocks a non-owner (403), admin ok', async () => {
    const h = buildService();
    const a = await h.service.apply(umpire, { fixtureId: 'fx1', role: 'MAIN' }, ctx);
    await expect(h.service.accept(otherOrg, a.id, ctx)).rejects.toMatchObject({ statusCode: 403 });
    const accepted = await h.service.accept(admin, a.id, ctx);
    expect(accepted.status).toBe('ACCEPTED');
  });

  it('cannot accept an assignment that is not applied (409)', async () => {
    const h = buildService();
    const a = await h.service.apply(umpire, { fixtureId: 'fx1', role: 'MAIN' }, ctx);
    await h.service.accept(organizer, a.id, ctx);
    await expect(h.service.accept(organizer, a.id, ctx)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('organizer assigns an umpire directly (ACCEPTED) and validates the umpire exists', async () => {
    const h = buildService();
    const a = await h.service.assign(organizer, { fixtureId: 'fx1', umpireId: 'ump1', role: 'THIRD' }, ctx);
    expect(a.status).toBe('ACCEPTED');
    expect(a.umpireId).toBe('ump1');
    await expect(
      h.service.assign(organizer, { fixtureId: 'fx1', umpireId: 'ghost', role: 'RESERVE' }, ctx),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('blocks a non-owning organizer from assigning (403)', async () => {
    const h = buildService();
    await expect(
      h.service.assign(otherOrg, { fixtureId: 'fx1', umpireId: 'ump1', role: 'MAIN' }, ctx),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('rejects accepting an umpire who already has an overlapping ACCEPTED slot (409)', async () => {
    const h = buildService();
    // ump1 already ACCEPTED on another fixture over the same window
    await h.service.assign(organizer, { fixtureId: 'fxA', umpireId: 'ump1', role: 'MAIN' }, ctx);
    // apply to a second, overlapping fixture and try to accept
    const app = await h.service.apply(umpire, { fixtureId: 'fxB', role: 'MAIN' }, ctx);
    await expect(h.service.accept(organizer, app.id, ctx)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('lets the umpire withdraw their own slot but blocks another user (403)', async () => {
    const h = buildService();
    const a = await h.service.apply(umpire, { fixtureId: 'fx1', role: 'MAIN' }, ctx);
    await expect(h.service.withdraw(otherUmpire, a.id, ctx)).rejects.toMatchObject({ statusCode: 403 });
    const w = await h.service.withdraw(umpire, a.id, ctx);
    expect(w.status).toBe('WITHDRAWN');
  });

  it('cannot withdraw an already-declined assignment (409)', async () => {
    const h = buildService();
    const a = await h.service.apply(umpire, { fixtureId: 'fx1', role: 'MAIN' }, ctx);
    await h.service.decline(organizer, a.id, ctx);
    await expect(h.service.withdraw(umpire, a.id, ctx)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('exposes detail to the umpire, fixture organizer, and admin, but not a stranger (403)', async () => {
    const h = buildService();
    const a = await h.service.apply(umpire, { fixtureId: 'fx1', role: 'MAIN' }, ctx);
    expect((await h.service.getById(umpire, a.id)).id).toBe(a.id);
    expect((await h.service.getById(organizer, a.id)).id).toBe(a.id);
    expect((await h.service.getById(admin, a.id)).id).toBe(a.id);
    await expect(h.service.getById(otherOrg, a.id)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('lists the caller’s own assignments and a fixture’s queue (owner-scoped)', async () => {
    const h = buildService();
    await h.service.apply(umpire, { fixtureId: 'fx1', role: 'MAIN' }, ctx);
    await h.service.apply(umpire, { fixtureId: 'fx1', role: 'SQUARE_LEG' }, ctx);

    const mine = await h.service.listMine(umpire, { page: 1, pageSize: 20 });
    expect(mine.total).toBe(2);

    const queue = await h.service.listForFixture(organizer, 'fx1', { page: 1, pageSize: 20 });
    expect(queue.total).toBe(2);
    await expect(h.service.listForFixture(otherOrg, 'fx1', { page: 1, pageSize: 20 })).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it('syncFixtureWindow realigns live assignment windows and notifies umpires', async () => {
    const h = buildService();
    const a = await h.service.apply(umpire, { fixtureId: 'fx1', role: 'MAIN' }, ctx);
    await h.service.accept(organizer, a.id, ctx);
    h.notify.mockClear();

    const newStart = new Date('2026-06-11T09:00:00Z');
    const newEnd = new Date('2026-06-11T12:00:00Z');
    await h.service.syncFixtureWindow('fx1', newStart, newEnd);

    const row = await h.repo.findById(a.id);
    expect(row?.startTime.toISOString()).toBe(newStart.toISOString());
    expect(h.notify).toHaveBeenCalledTimes(1);
  });

  it('releaseFixture withdraws live assignments when a fixture is cancelled', async () => {
    const h = buildService();
    const a = await h.service.apply(umpire, { fixtureId: 'fx1', role: 'MAIN' }, ctx);
    await h.service.accept(organizer, a.id, ctx);
    await h.service.releaseFixture('fx1');
    const row = await h.repo.findById(a.id);
    expect(row?.status).toBe('WITHDRAWN');
  });
});
