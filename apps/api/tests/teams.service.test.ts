import { describe, it, expect, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { PublicUser } from '@nforce/shared';
import { TeamService } from '../src/modules/teams/teams.service.js';
import type {
  TeamRepository,
  TeamWithDetails,
  RosterEntryWithRefs,
} from '../src/modules/teams/teams.repository.js';
import type { TournamentService } from '../src/modules/tournaments/tournaments.service.js';
import type { AuthService } from '../src/modules/auth/auth.service.js';
import type { NotificationService } from '../src/modules/notifications/notifications.service.js';
import type { AuthUser } from '../src/plugins/auth.js';

// --- fakes -----------------------------------------------------------------

const MANAGER = { id: 'mgr1', firstName: 'Meg', lastName: 'Manager', email: 'm@e.com' };

function makePlayer(p: Partial<PublicUser> = {}): PublicUser {
  return {
    id: p.id ?? 'ply1',
    email: p.email ?? 'p@e.com',
    firstName: p.firstName ?? 'Pat',
    lastName: p.lastName ?? 'Player',
    phone: null,
    dateOfBirth: null,
    emailVerified: true,
    roles: ['PLAYER'],
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

type RosterRow = RosterEntryWithRefs;

class FakeRepo {
  teams = new Map<string, TeamWithDetails>();
  roster = new Map<string, RosterRow>();
  private tSeq = 0;
  private rSeq = 0;

  async create(data: { name: string; managerId: string; tournamentId: string | null }) {
    const id = `team_${++this.tSeq}`;
    const now = new Date('2026-02-01T00:00:00Z');
    const row = {
      id,
      name: data.name,
      managerId: data.managerId,
      tournamentId: data.tournamentId,
      createdAt: now,
      updatedAt: now,
      manager: { ...MANAGER, id: data.managerId },
      roster: [],
    } as unknown as TeamWithDetails;
    this.teams.set(id, row);
    return row;
  }

  async findById(id: string) {
    const team = this.teams.get(id);
    if (!team) return null;
    // Refresh the embedded roster from the roster map.
    return { ...team, roster: [...this.roster.values()].filter((r) => r.teamId === id) } as TeamWithDetails;
  }

  async update(id: string, data: Record<string, unknown>) {
    const team = this.teams.get(id)!;
    const next = { ...team };
    if (typeof data.name === 'string') next.name = data.name;
    const t = data.tournament as { connect?: { id: string }; disconnect?: boolean } | undefined;
    if (t?.connect) next.tournamentId = t.connect.id;
    if (t?.disconnect) next.tournamentId = null;
    next.updatedAt = new Date();
    this.teams.set(id, next);
    return this.findById(id) as Promise<TeamWithDetails>;
  }

  async delete(id: string) {
    this.teams.delete(id);
    for (const [k, v] of this.roster) if (v.teamId === id) this.roster.delete(k);
  }

  async list({ where, skip, take }: { where: Record<string, unknown>; skip: number; take: number }) {
    const all = [...this.teams.keys()].map((id) => this.teams.get(id)!).filter((t) => {
      if (where.managerId && t.managerId !== where.managerId) return false;
      if (where.tournamentId && t.tournamentId !== where.tournamentId) return false;
      return true;
    });
    return [all.slice(skip, skip + take), all.length] as [TeamWithDetails[], number];
  }

  async findRosterEntry(teamId: string, playerId: string) {
    return [...this.roster.values()].find((r) => r.teamId === teamId && r.playerId === playerId) ?? null;
  }

  async findRosterById(id: string) {
    return this.roster.get(id) ?? null;
  }

  async createRosterEntry(data: {
    teamId: string;
    playerId: string;
    jerseyNumber: number | null;
    status: string;
  }) {
    const id = `roster_${++this.rSeq}`;
    const team = this.teams.get(data.teamId);
    const row = {
      id,
      teamId: data.teamId,
      playerId: data.playerId,
      jerseyNumber: data.jerseyNumber,
      status: data.status,
      invitedAt: new Date('2026-02-01T00:00:00Z'),
      joinedAt: null,
      player: { id: data.playerId, firstName: 'Pat', lastName: 'Player', email: 'p@e.com' },
      team: team ? { id: team.id, name: team.name } : null,
    } as unknown as RosterRow;
    this.roster.set(id, row);
    return row;
  }

  async updateRosterEntry(id: string, data: Record<string, unknown>) {
    const next = { ...this.roster.get(id)!, ...data } as RosterRow;
    this.roster.set(id, next);
    return next;
  }

  async listRoster({ where, skip, take }: { where: Record<string, unknown>; skip: number; take: number }) {
    const all = [...this.roster.values()].filter((r) => {
      if (where.playerId && r.playerId !== where.playerId) return false;
      if (where.status && r.status !== where.status) return false;
      return true;
    });
    return [all.slice(skip, skip + take), all.length] as [RosterRow[], number];
  }
}

function buildService(opts: { tournamentExists?: boolean } = {}) {
  const repo = new FakeRepo();
  const prisma = { auditLog: { create: vi.fn(async () => ({})) } } as unknown as PrismaClient;
  const notify = vi.fn(async () => ({}));
  const getById =
    opts.tournamentExists === false
      ? vi.fn(async () => {
          throw Object.assign(new Error('Tournament not found'), { statusCode: 404 });
        })
      : vi.fn(async () => ({ id: 'trn1' }));

  const service = new TeamService({
    repo: repo as unknown as TeamRepository,
    prisma,
    log: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } as never,
    tournaments: { getById } as unknown as TournamentService,
    users: { me: vi.fn(async (id: string) => makePlayer({ id })) } as unknown as AuthService,
    notifications: { notify } as unknown as NotificationService,
    now: () => new Date('2026-02-01T00:00:00Z'),
  });
  return { service, repo, notify, getById };
}

const manager: AuthUser = { sub: 'mgr1', email: 'm@e.com', roles: ['TEAM_MANAGER'] };
const otherMgr: AuthUser = { sub: 'mgr2', email: 'm2@e.com', roles: ['TEAM_MANAGER'] };
const admin: AuthUser = { sub: 'admin1', email: 'a@e.com', roles: ['PLATFORM_ADMIN'] };
const player: AuthUser = { sub: 'ply1', email: 'p@e.com', roles: ['PLAYER'] };
const player2: AuthUser = { sub: 'ply2', email: 'p2@e.com', roles: ['PLAYER'] };
const ctx = { ipAddress: '127.0.0.1', userAgent: 'test' };

// --- tests -----------------------------------------------------------------

describe('TeamService', () => {
  it('creates a team owned by the manager', async () => {
    const h = buildService();
    const team = await h.service.create(manager, { name: 'Strikers' }, ctx);
    expect(team.name).toBe('Strikers');
    expect(team.managerId).toBe('mgr1');
    expect(team.roster).toEqual([]);
  });

  it('validates the tournament link on create (404 when missing)', async () => {
    const h = buildService({ tournamentExists: false });
    await expect(h.service.create(manager, { name: 'Strikers', tournamentId: 'nope' }, ctx)).rejects.toMatchObject(
      { statusCode: 404 },
    );
  });

  it('lists only the caller’s own teams', async () => {
    const h = buildService();
    await h.service.create(manager, { name: 'A' }, ctx);
    await h.service.create(otherMgr, { name: 'B' }, ctx);
    const mine = await h.service.listMine(manager, { page: 1, pageSize: 20 });
    expect(mine.total).toBe(1);
    expect(mine.items[0].name).toBe('A');
  });

  it('shows team detail to the manager and roster members, but not to unrelated users (403)', async () => {
    const h = buildService();
    const team = await h.service.create(manager, { name: 'A' }, ctx);
    await h.service.invite(manager, team.id, { playerId: 'ply1' }, ctx);

    expect((await h.service.getById(manager, team.id)).id).toBe(team.id);
    expect((await h.service.getById(player, team.id)).id).toBe(team.id); // roster member
    await expect(h.service.getById(player2, team.id)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('lets the manager rename the team but blocks a non-manager (403)', async () => {
    const h = buildService();
    const team = await h.service.create(manager, { name: 'A' }, ctx);
    await expect(h.service.update(otherMgr, team.id, { name: 'X' }, ctx)).rejects.toMatchObject({
      statusCode: 403,
    });
    const updated = await h.service.update(manager, team.id, { name: 'Aces' }, ctx);
    expect(updated.name).toBe('Aces');
  });

  it('links and unlinks a tournament on update', async () => {
    const h = buildService();
    const team = await h.service.create(manager, { name: 'A' }, ctx);
    const linked = await h.service.update(manager, team.id, { tournamentId: 'trn1' }, ctx);
    expect(linked.tournamentId).toBe('trn1');
    const unlinked = await h.service.update(manager, team.id, { tournamentId: null }, ctx);
    expect(unlinked.tournamentId).toBeNull();
  });

  it('lets the manager delete the team but blocks a non-manager (403)', async () => {
    const h = buildService();
    const team = await h.service.create(manager, { name: 'A' }, ctx);
    await expect(h.service.delete(otherMgr, team.id, ctx)).rejects.toMatchObject({ statusCode: 403 });
    await h.service.delete(manager, team.id, ctx);
    await expect(h.service.getById(manager, team.id)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('invites a player as INVITED and notifies them', async () => {
    const h = buildService();
    const team = await h.service.create(manager, { name: 'A' }, ctx);
    const entry = await h.service.invite(manager, team.id, { playerId: 'ply1', jerseyNumber: 7 }, ctx);
    expect(entry.status).toBe('INVITED');
    expect(entry.jerseyNumber).toBe(7);
    expect(h.notify).toHaveBeenCalledTimes(1);
  });

  it('rejects inviting a player who is already on the roster (409)', async () => {
    const h = buildService();
    const team = await h.service.create(manager, { name: 'A' }, ctx);
    await h.service.invite(manager, team.id, { playerId: 'ply1' }, ctx);
    await expect(h.service.invite(manager, team.id, { playerId: 'ply1' }, ctx)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('re-invites a player who previously declined', async () => {
    const h = buildService();
    const team = await h.service.create(manager, { name: 'A' }, ctx);
    const first = await h.service.invite(manager, team.id, { playerId: 'ply1' }, ctx);
    await h.service.decline(player, first.id, ctx);
    const again = await h.service.invite(manager, team.id, { playerId: 'ply1' }, ctx);
    expect(again.id).toBe(first.id); // same row reused
    expect(again.status).toBe('INVITED');
  });

  it('lets the invited player accept (ACTIVE + joinedAt), but blocks another user (403)', async () => {
    const h = buildService();
    const team = await h.service.create(manager, { name: 'A' }, ctx);
    const entry = await h.service.invite(manager, team.id, { playerId: 'ply1' }, ctx);
    await expect(h.service.accept(player2, entry.id, ctx)).rejects.toMatchObject({ statusCode: 403 });
    const accepted = await h.service.accept(player, entry.id, ctx);
    expect(accepted.status).toBe('ACTIVE');
    expect(accepted.joinedAt).not.toBeNull();
  });

  it('cannot accept an invitation that is no longer pending (409)', async () => {
    const h = buildService();
    const team = await h.service.create(manager, { name: 'A' }, ctx);
    const entry = await h.service.invite(manager, team.id, { playerId: 'ply1' }, ctx);
    await h.service.accept(player, entry.id, ctx);
    await expect(h.service.accept(player, entry.id, ctx)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('lets the invited player decline and notifies the manager', async () => {
    const h = buildService();
    const team = await h.service.create(manager, { name: 'A' }, ctx);
    const entry = await h.service.invite(manager, team.id, { playerId: 'ply1' }, ctx);
    h.notify.mockClear();
    const declined = await h.service.decline(player, entry.id, ctx);
    expect(declined.status).toBe('DECLINED');
    expect(h.notify).toHaveBeenCalledTimes(1);
  });

  it('lets the manager remove a roster member but blocks a non-manager (403)', async () => {
    const h = buildService();
    const team = await h.service.create(manager, { name: 'A' }, ctx);
    const entry = await h.service.invite(manager, team.id, { playerId: 'ply1' }, ctx);
    await expect(h.service.remove(otherMgr, entry.id, ctx)).rejects.toMatchObject({ statusCode: 403 });
    const removed = await h.service.remove(manager, entry.id, ctx);
    expect(removed.status).toBe('REMOVED');
  });

  it('lists the caller’s own roster entries', async () => {
    const h = buildService();
    const team = await h.service.create(manager, { name: 'A' }, ctx);
    await h.service.invite(manager, team.id, { playerId: 'ply1' }, ctx);
    const mine = await h.service.listMyRoster(player, { page: 1, pageSize: 20 });
    expect(mine.total).toBe(1);
    expect(mine.items[0].playerId).toBe('ply1');
    expect(mine.items[0].team?.name).toBe('A');
  });

  it('lets a PLATFORM_ADMIN manage another manager’s team', async () => {
    const h = buildService();
    const team = await h.service.create(manager, { name: 'A' }, ctx);
    const entry = await h.service.invite(admin, team.id, { playerId: 'ply1' }, ctx);
    expect(entry.status).toBe('INVITED');
  });
});
