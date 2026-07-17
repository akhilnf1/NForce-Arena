import { describe, it, expect, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { PublicFixture, PublicTournament } from '@nforce/shared';
import { ResultService } from '../src/modules/results/results.service.js';
import type { ResultRepository, StandingRow } from '../src/modules/results/results.repository.js';
import type { FixtureService } from '../src/modules/fixtures/fixtures.service.js';
import type { TournamentService } from '../src/modules/tournaments/tournaments.service.js';
import type { TeamService } from '../src/modules/teams/teams.service.js';
import type { NotificationService } from '../src/modules/notifications/notifications.service.js';
import { NotFoundError } from '../src/lib/errors.js';
import type { AuthUser } from '../src/plugins/auth.js';

// --- fixtures registry -----------------------------------------------------

interface FixtureSeed {
  id: string;
  tournamentId: string;
  homeTeamId: string | null;
  awayTeamId: string | null;
  status?: PublicFixture['status'];
}

const FIXTURES: Record<string, FixtureSeed> = {
  fx1: { id: 'fx1', tournamentId: 'trn1', homeTeamId: 'tA', awayTeamId: 'tB' },
  fx2: { id: 'fx2', tournamentId: 'trn1', homeTeamId: 'tA', awayTeamId: 'tC' },
  fx3: { id: 'fx3', tournamentId: 'trn1', homeTeamId: 'tB', awayTeamId: 'tC' },
  fxNoAway: { id: 'fxNoAway', tournamentId: 'trn1', homeTeamId: 'tA', awayTeamId: null },
  fxCancelled: { id: 'fxCancelled', tournamentId: 'trn1', homeTeamId: 'tA', awayTeamId: 'tB', status: 'CANCELLED' },
};

const TEAM_NAMES: Record<string, string> = { tA: 'Alphas', tB: 'Bravos', tC: 'Charlies' };
const MANAGER_OF: Record<string, string> = { tA: 'mgrA', tB: 'mgrB', tC: 'mgrC' };

function makeFixture(seed: FixtureSeed): PublicFixture {
  return {
    id: seed.id,
    tournamentId: seed.tournamentId,
    homeTeamId: seed.homeTeamId,
    awayTeamId: seed.awayTeamId,
    groundId: null,
    round: null,
    matchNumber: null,
    scheduledStart: '2026-06-10T09:00:00.000Z',
    scheduledEnd: '2026-06-10T12:00:00.000Z',
    status: seed.status ?? 'SCHEDULED',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    homeTeam: seed.homeTeamId ? { id: seed.homeTeamId, name: TEAM_NAMES[seed.homeTeamId] } : null,
    awayTeam: seed.awayTeamId ? { id: seed.awayTeamId, name: TEAM_NAMES[seed.awayTeamId] } : null,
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

// --- fake repository -------------------------------------------------------

class FakeRepo {
  results = new Map<string, Record<string, any>>();
  standings = new Map<string, StandingRow[]>();
  private seq = 0;

  async findByFixture(fixtureId: string) {
    return this.results.get(fixtureId) ?? null;
  }

  async upsert(fixtureId: string, data: Record<string, any>) {
    const fx = FIXTURES[fixtureId];
    const existing = this.results.get(fixtureId);
    const row = {
      id: existing?.id ?? `res_${++this.seq}`,
      fixtureId,
      ...data,
      _homeTeamId: fx.homeTeamId,
      _awayTeamId: fx.awayTeamId,
      _tournamentId: fx.tournamentId,
      createdAt: existing?.createdAt ?? new Date('2026-05-01T00:00:00Z'),
      updatedAt: new Date(),
    };
    this.results.set(fixtureId, row);
    return row as never;
  }

  async findForTournament(tournamentId: string) {
    return [...this.results.values()]
      .filter((r) => r._tournamentId === tournamentId)
      .map((r) => ({
        outcome: r.outcome,
        winnerTeamId: r.winnerTeamId,
        homeRuns: r.homeRuns,
        homeOvers: r.homeOvers,
        awayRuns: r.awayRuns,
        awayOvers: r.awayOvers,
        fixture: { homeTeamId: r._homeTeamId, awayTeamId: r._awayTeamId },
      })) as never;
  }

  async replaceStandings(tournamentId: string, rows: StandingRow[]) {
    this.standings.set(tournamentId, rows);
    return null;
  }

  async listStandings(tournamentId: string) {
    const rows = this.standings.get(tournamentId) ?? [];
    return rows.map((r) => ({
      id: `std_${r.teamId}`,
      tournamentId,
      ...r,
      team: { id: r.teamId, name: TEAM_NAMES[r.teamId] ?? r.teamId },
    })) as never;
  }
}

function buildService(opts: { organizerId?: string; publicThrows?: boolean } = {}) {
  const repo = new FakeRepo();
  const prisma = { auditLog: { create: vi.fn(async () => ({})) } } as unknown as PrismaClient;
  const notify = vi.fn(async () => ({}));
  const markCompleted = vi.fn(async () => {});

  const fixtures = {
    getPublic: vi.fn(async (id: string) => {
      const seed = FIXTURES[id];
      if (!seed) throw new NotFoundError('Fixture not found');
      return makeFixture(seed);
    }),
    markCompleted,
  } as unknown as FixtureService;

  const tournaments = {
    getById: vi.fn(async (id: string) => makeTournament(id, opts.organizerId ?? 'org1')),
    getPublic: vi.fn(async (id: string) => {
      if (opts.publicThrows) throw new NotFoundError('Tournament not found');
      return makeTournament(id, opts.organizerId ?? 'org1');
    }),
  } as unknown as TournamentService;

  const teams = {
    getInternal: vi.fn(async (id: string) => ({ id, name: TEAM_NAMES[id], managerId: MANAGER_OF[id] })),
  } as unknown as TeamService;

  const service = new ResultService({
    repo: repo as unknown as ResultRepository,
    prisma,
    log: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } as never,
    fixtures,
    tournaments,
    teams,
    notifications: { notify } as unknown as NotificationService,
  });
  return { service, repo, notify, markCompleted };
}

const organizer: AuthUser = { sub: 'org1', email: 'org1@e.com', roles: ['ORGANIZER'] };
const otherOrg: AuthUser = { sub: 'org2', email: 'org2@e.com', roles: ['ORGANIZER'] };
const admin: AuthUser = { sub: 'admin1', email: 'a@e.com', roles: ['PLATFORM_ADMIN'] };
const ctx = { ipAddress: '127.0.0.1', userAgent: 'test' };

const byTeam = (items: { teamId: string }[], teamId: string) => items.find((i) => i.teamId === teamId)!;

// --- tests -----------------------------------------------------------------

describe('ResultService', () => {
  it('enters a WIN, completes the fixture, computes standings, and notifies managers', async () => {
    const h = buildService();
    const r = await h.service.enterResult(
      organizer,
      'fx1',
      { outcome: 'WIN', winnerTeamId: 'tA', homeRuns: 150, homeOvers: 20, awayRuns: 140, awayOvers: 20 },
      ctx,
    );
    expect(r.outcome).toBe('WIN');
    expect(r.winnerTeamId).toBe('tA');
    expect(h.markCompleted).toHaveBeenCalledWith('fx1');
    expect(h.notify).toHaveBeenCalledTimes(2);

    const { items } = await h.service.getStandings('trn1');
    expect(items).toHaveLength(2);
    const a = byTeam(items, 'tA');
    const b = byTeam(items, 'tB');
    expect(a).toMatchObject({ played: 1, won: 1, points: 2, rank: 1 });
    expect(b).toMatchObject({ played: 1, lost: 1, points: 0, rank: 2 });
    expect(a.netRunRate).toBe(0.5);
    expect(b.netRunRate).toBe(-0.5);
  });

  it('blocks a non-owning organizer (403), but an admin can enter a result', async () => {
    const h = buildService();
    await expect(
      h.service.enterResult(otherOrg, 'fx1', { outcome: 'TIE' }, ctx),
    ).rejects.toMatchObject({ statusCode: 403 });
    const r = await h.service.enterResult(admin, 'fx1', { outcome: 'TIE' }, ctx);
    expect(r.outcome).toBe('TIE');
  });

  it('rejects a result when the fixture is missing a team (400)', async () => {
    const h = buildService();
    await expect(
      h.service.enterResult(organizer, 'fxNoAway', { outcome: 'TIE' }, ctx),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('refuses to enter a result for a cancelled fixture (409)', async () => {
    const h = buildService();
    await expect(
      h.service.enterResult(organizer, 'fxCancelled', { outcome: 'WIN', winnerTeamId: 'tA' }, ctx),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('rejects a WIN whose winner is neither the home nor away team (400)', async () => {
    const h = buildService();
    await expect(
      h.service.enterResult(organizer, 'fx1', { outcome: 'WIN', winnerTeamId: 'tC' }, ctx),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('awards tie points to both teams on a TIE', async () => {
    const h = buildService();
    await h.service.enterResult(organizer, 'fx1', { outcome: 'TIE' }, ctx);
    const { items } = await h.service.getStandings('trn1');
    expect(byTeam(items, 'tA')).toMatchObject({ tied: 1, points: 1 });
    expect(byTeam(items, 'tB')).toMatchObject({ tied: 1, points: 1 });
  });

  it('awards no-result points to both teams on a NO_RESULT', async () => {
    const h = buildService();
    await h.service.enterResult(organizer, 'fx1', { outcome: 'NO_RESULT' }, ctx);
    const { items } = await h.service.getStandings('trn1');
    expect(byTeam(items, 'tA')).toMatchObject({ noResult: 1, points: 1 });
    expect(byTeam(items, 'tB')).toMatchObject({ noResult: 1, points: 1 });
  });

  it('is idempotent — re-entering a fixture result does not double-count', async () => {
    const h = buildService();
    await h.service.enterResult(organizer, 'fx1', { outcome: 'WIN', winnerTeamId: 'tA' }, ctx);
    await h.service.enterResult(organizer, 'fx1', { outcome: 'WIN', winnerTeamId: 'tB' }, ctx); // correction
    const { items } = await h.service.getStandings('trn1');
    expect(byTeam(items, 'tA')).toMatchObject({ played: 1, won: 0, lost: 1, points: 0 });
    expect(byTeam(items, 'tB')).toMatchObject({ played: 1, won: 1, points: 2 });
  });

  it('aggregates across fixtures and ranks by points then NRR', async () => {
    const h = buildService();
    // tA beats tB and tC; tB and tC both notch a win over the other's group via NR — set up a points tie
    await h.service.enterResult(organizer, 'fx1', { outcome: 'WIN', winnerTeamId: 'tA', homeRuns: 200, homeOvers: 20, awayRuns: 150, awayOvers: 20 }, ctx);
    await h.service.enterResult(organizer, 'fx2', { outcome: 'WIN', winnerTeamId: 'tA', homeRuns: 180, homeOvers: 20, awayRuns: 170, awayOvers: 20 }, ctx);
    await h.service.enterResult(organizer, 'fx3', { outcome: 'TIE', homeRuns: 160, homeOvers: 20, awayRuns: 160, awayOvers: 20 }, ctx);

    const { items } = await h.service.getStandings('trn1');
    expect(items).toHaveLength(3);
    // tA: 2 wins = 4 pts, rank 1
    expect(byTeam(items, 'tA')).toMatchObject({ played: 2, won: 2, points: 4, rank: 1 });
    // tB & tC each: 1 loss + 1 tie = 1 pt — a genuine points tie broken by NRR.
    // tB: (150+160)/40 − (200+160)/40 = 7.75 − 9.0  = -1.25
    // tC: (170+160)/40 − (180+160)/40 = 8.25 − 8.5  = -0.25  → tC ranks ahead of tB
    expect(byTeam(items, 'tB')).toMatchObject({ points: 1, netRunRate: -1.25, rank: 3 });
    expect(byTeam(items, 'tC')).toMatchObject({ points: 1, netRunRate: -0.25, rank: 2 });
    // full order is decided by points then NRR — asserts the tiebreak, not just contiguity
    expect(items.map((i) => i.teamId)).toEqual(['tA', 'tC', 'tB']);
    expect(items.map((i) => i.rank)).toEqual([1, 2, 3]);
  });

  it('returns the standings 404 when the tournament is not public', async () => {
    const h = buildService({ publicThrows: true });
    await expect(h.service.getStandings('trn1')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('getForFixture returns null before entry and the result afterwards', async () => {
    const h = buildService();
    expect(await h.service.getForFixture('fx1')).toBeNull();
    await h.service.enterResult(organizer, 'fx1', { outcome: 'DRAW' }, ctx);
    const r = await h.service.getForFixture('fx1');
    expect(r?.outcome).toBe('DRAW');
  });
});
