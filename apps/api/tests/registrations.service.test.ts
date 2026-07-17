import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { PrismaClient, RegistrationStatus } from '@prisma/client';
import type { PublicTournament, PublicUser } from '@nforce/shared';
import { RegistrationService } from '../src/modules/registrations/registrations.service.js';
import type { RegistrationRepository, RegistrationWithPlayer, ListArgs } from '../src/modules/registrations/registrations.repository.js';
import type { TournamentService } from '../src/modules/tournaments/tournaments.service.js';
import type { AuthService } from '../src/modules/auth/auth.service.js';
import type { NotificationService } from '../src/modules/notifications/notifications.service.js';
import type { AuthUser } from '../src/plugins/auth.js';

// --- fakes -----------------------------------------------------------------

function makeTournament(p: Partial<PublicTournament> = {}): PublicTournament {
  return {
    id: p.id ?? 'trn1',
    name: p.name ?? 'Summer Cup',
    description: null,
    organizerId: p.organizerId ?? 'org1',
    format: 'LEAGUE',
    status: p.status ?? 'REGISTRATION_OPEN',
    startDate: p.startDate ?? '2026-06-01T00:00:00.000Z',
    endDate: p.endDate ?? '2026-06-30T00:00:00.000Z',
    registrationOpensAt: p.registrationOpensAt ?? null,
    registrationClosesAt: p.registrationClosesAt ?? null,
    minAge: p.minAge ?? null,
    maxAge: p.maxAge ?? null,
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

function makePlayer(p: Partial<PublicUser> = {}): PublicUser {
  return {
    id: p.id ?? 'ply1',
    email: p.email ?? 'p@e.com',
    firstName: 'Pat',
    lastName: 'Player',
    phone: null,
    dateOfBirth: p.dateOfBirth ?? null,
    emailVerified: true,
    roles: ['PLAYER'],
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

class FakeRepo {
  rows = new Map<string, RegistrationWithPlayer>();
  private seq = 0;

  async create(data: { tournamentId: string; playerId: string; teamId: string | null; status: RegistrationStatus }) {
    const id = `reg_${++this.seq}`;
    const now = new Date('2026-02-01T00:00:00Z');
    const row = {
      id,
      tournamentId: data.tournamentId,
      playerId: data.playerId,
      teamId: data.teamId,
      status: data.status,
      registeredAt: now,
      createdAt: now,
      updatedAt: now,
      player: { id: data.playerId, firstName: 'Pat', lastName: 'Player', email: 'p@e.com' },
    } as RegistrationWithPlayer;
    this.rows.set(id, row);
    return row;
  }
  async findById(id: string) {
    return this.rows.get(id) ?? null;
  }
  async findOutstanding(tournamentId: string, playerId: string) {
    return (
      [...this.rows.values()].find(
        (r) =>
          r.tournamentId === tournamentId &&
          r.playerId === playerId &&
          (r.status === 'PENDING' || r.status === 'ACTIVE'),
      ) ?? null
    );
  }
  async updateStatus(id: string, status: RegistrationStatus) {
    const updated = { ...this.rows.get(id)!, status, updatedAt: new Date() } as RegistrationWithPlayer;
    this.rows.set(id, updated);
    return updated;
  }
  async list({ where, skip, take }: ListArgs): Promise<[RegistrationWithPlayer[], number]> {
    const w = where as Record<string, unknown>;
    const all = [...this.rows.values()].filter((r) => {
      if (w.tournamentId && r.tournamentId !== w.tournamentId) return false;
      if (w.playerId && r.playerId !== w.playerId) return false;
      if (w.status && r.status !== w.status) return false;
      return true;
    });
    return [all.slice(skip, skip + take), all.length];
  }
}

function buildService(opts: { tournament?: PublicTournament; player?: PublicUser; now?: Date } = {}) {
  const repo = new FakeRepo();
  const tournament = opts.tournament ?? makeTournament();
  const player = opts.player ?? makePlayer();
  const prisma = { auditLog: { create: vi.fn(async () => ({})) } } as unknown as PrismaClient;
  const notify = vi.fn(async () => ({}));

  const service = new RegistrationService({
    repo: repo as unknown as RegistrationRepository,
    prisma,
    log: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } as never,
    tournaments: { getById: vi.fn(async () => tournament) } as unknown as TournamentService,
    users: { me: vi.fn(async () => player) } as unknown as AuthService,
    notifications: { notify } as unknown as NotificationService,
    now: () => opts.now ?? new Date('2026-02-01T00:00:00Z'),
  });
  return { service, repo, notify };
}

const player: AuthUser = { sub: 'ply1', email: 'p@e.com', roles: ['PLAYER'] };
const owner: AuthUser = { sub: 'org1', email: 'o@e.com', roles: ['ORGANIZER'] };
const otherOrg: AuthUser = { sub: 'org2', email: 'o2@e.com', roles: ['ORGANIZER'] };
const admin: AuthUser = { sub: 'admin1', email: 'a@e.com', roles: ['PLATFORM_ADMIN'] };
const ctx = { ipAddress: '127.0.0.1', userAgent: 'test' };

// --- tests -----------------------------------------------------------------

describe('RegistrationService', () => {
  it('registers a player as PENDING and notifies player + organizer', async () => {
    const h = buildService();
    const reg = await h.service.register(player, { tournamentId: 'trn1' }, ctx);
    expect(reg.status).toBe('PENDING');
    expect(reg.playerId).toBe('ply1');
    expect(h.notify).toHaveBeenCalledTimes(2);
  });

  it('refuses registration when the tournament is not accepting registrations (409)', async () => {
    const h = buildService({ tournament: makeTournament({ status: 'PUBLISHED' }) });
    await expect(h.service.register(player, { tournamentId: 'trn1' }, ctx)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('refuses registration after the window has closed (409)', async () => {
    const h = buildService({
      tournament: makeTournament({ registrationClosesAt: '2026-01-15T00:00:00.000Z' }),
      now: new Date('2026-02-01T00:00:00Z'),
    });
    await expect(h.service.register(player, { tournamentId: 'trn1' }, ctx)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('refuses registration when the player is under the minimum age (400)', async () => {
    const h = buildService({
      tournament: makeTournament({ minAge: 18 }),
      player: makePlayer({ dateOfBirth: '2012-01-01T00:00:00.000Z' }), // 14 as-of startDate
    });
    await expect(h.service.register(player, { tournamentId: 'trn1' }, ctx)).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it('allows an age-eligible player and rejects a duplicate outstanding registration (409)', async () => {
    const h = buildService({
      tournament: makeTournament({ minAge: 12, maxAge: 40 }),
      player: makePlayer({ dateOfBirth: '2000-01-01T00:00:00.000Z' }), // 26 as-of startDate
    });
    await h.service.register(player, { tournamentId: 'trn1' }, ctx);
    await expect(h.service.register(player, { tournamentId: 'trn1' }, ctx)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('lets the organizer approve a pending registration', async () => {
    const h = buildService();
    const reg = await h.service.register(player, { tournamentId: 'trn1' }, ctx);
    const approved = await h.service.approve(owner, reg.id, ctx);
    expect(approved.status).toBe('ACTIVE');
  });

  it('lets a PLATFORM_ADMIN approve, but blocks a non-owning organizer (403)', async () => {
    const h = buildService();
    const reg = await h.service.register(player, { tournamentId: 'trn1' }, ctx);
    await expect(h.service.approve(otherOrg, reg.id, ctx)).rejects.toMatchObject({ statusCode: 403 });
    const approved = await h.service.approve(admin, reg.id, ctx);
    expect(approved.status).toBe('ACTIVE');
  });

  it('cannot approve a registration that is not pending (409)', async () => {
    const h = buildService();
    const reg = await h.service.register(player, { tournamentId: 'trn1' }, ctx);
    await h.service.approve(owner, reg.id, ctx);
    await expect(h.service.approve(owner, reg.id, ctx)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('lets the organizer reject a pending registration', async () => {
    const h = buildService();
    const reg = await h.service.register(player, { tournamentId: 'trn1' }, ctx);
    const rejected = await h.service.reject(owner, reg.id, ctx);
    expect(rejected.status).toBe('REJECTED');
  });

  it('lets the owning player withdraw but blocks another user (403)', async () => {
    const h = buildService();
    const reg = await h.service.register(player, { tournamentId: 'trn1' }, ctx);
    await expect(h.service.withdraw(otherOrg, reg.id, ctx)).rejects.toMatchObject({ statusCode: 403 });
    const withdrawn = await h.service.withdraw(player, reg.id, ctx);
    expect(withdrawn.status).toBe('WITHDRAWN');
  });

  it('lists a tournament’s registrations only for its owner/admin', async () => {
    const h = buildService();
    await h.service.register(player, { tournamentId: 'trn1' }, ctx);
    await expect(h.service.listForTournament(otherOrg, 'trn1', { page: 1, pageSize: 20 })).rejects.toMatchObject({
      statusCode: 403,
    });
    const page = await h.service.listForTournament(owner, 'trn1', { page: 1, pageSize: 20 });
    expect(page.total).toBe(1);
  });

  it('lists the caller’s own registrations', async () => {
    const h = buildService();
    await h.service.register(player, { tournamentId: 'trn1' }, ctx);
    const mine = await h.service.listMine(player, { page: 1, pageSize: 20 });
    expect(mine.total).toBe(1);
    expect(mine.items[0].playerId).toBe('ply1');
  });
});
