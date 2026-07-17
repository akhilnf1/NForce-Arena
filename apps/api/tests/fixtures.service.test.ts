import { describe, it, expect, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { PublicBooking, PublicGround, PublicTeam, PublicTournament } from '@nforce/shared';
import { FixtureService } from '../src/modules/fixtures/fixtures.service.js';
import type {
  FixtureRepository,
  FixtureWithRelations,
  ListArgs,
} from '../src/modules/fixtures/fixtures.repository.js';
import type { TournamentService } from '../src/modules/tournaments/tournaments.service.js';
import type { TeamService } from '../src/modules/teams/teams.service.js';
import type { GroundService } from '../src/modules/grounds/grounds.service.js';
import type { BookingService } from '../src/modules/bookings/bookings.service.js';
import type { NotificationService } from '../src/modules/notifications/notifications.service.js';
import { NotFoundError } from '../src/lib/errors.js';
import type { AuthUser } from '../src/plugins/auth.js';

// --- fixtures --------------------------------------------------------------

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

interface TeamSeed {
  id: string;
  name: string;
  tournamentId: string | null;
  managerId: string;
}

function makeTeam(s: TeamSeed): PublicTeam {
  return {
    id: s.id,
    name: s.name,
    tournamentId: s.tournamentId,
    managerId: s.managerId,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    manager: { id: s.managerId, firstName: 'Mandy', lastName: 'Manager', email: `${s.managerId}@e.com` },
    roster: [],
  };
}

function makeGround(id = 'grd1'): PublicGround {
  return {
    id,
    ownerId: 'own1',
    name: 'The Oval',
    address: null,
    capacity: null,
    pitchType: null,
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    owner: { id: 'own1', firstName: 'Olive', lastName: 'Owner', email: 'own1@e.com' },
  };
}

const slot = (fromHour: number, toHour: number) => ({
  scheduledStart: new Date(`2026-06-10T${String(fromHour).padStart(2, '0')}:00:00Z`),
  scheduledEnd: new Date(`2026-06-10T${String(toHour).padStart(2, '0')}:00:00Z`),
});

const ref = (map: Record<string, { id: string; name: string }>, id: string) =>
  map[id] ? { id: map[id].id, name: map[id].name } : { id, name: id };

// --- fake repository -------------------------------------------------------

class FakeRepo {
  rows = new Map<string, FixtureWithRelations>();
  private seq = 0;

  constructor(
    private readonly teams: Record<string, TeamSeed>,
    private readonly grounds: Record<string, { id: string; name: string }>,
    private readonly organizerByTournament: Record<string, string>,
  ) {}

  async create(data: Record<string, unknown>): Promise<FixtureWithRelations> {
    const id = `fx_${++this.seq}`;
    const now = new Date('2026-05-01T00:00:00Z');
    const homeTeamId = (data.homeTeamId as string | null) ?? null;
    const awayTeamId = (data.awayTeamId as string | null) ?? null;
    const groundId = (data.groundId as string | null) ?? null;
    const row = {
      id,
      tournamentId: data.tournamentId,
      homeTeamId,
      awayTeamId,
      groundId,
      round: (data.round as string | null) ?? null,
      matchNumber: (data.matchNumber as number | null) ?? null,
      scheduledStart: data.scheduledStart,
      scheduledEnd: data.scheduledEnd,
      status: data.status ?? 'SCHEDULED',
      createdAt: now,
      updatedAt: now,
      homeTeam: homeTeamId ? ref(this.teams, homeTeamId) : null,
      awayTeam: awayTeamId ? ref(this.teams, awayTeamId) : null,
      ground: groundId ? ref(this.grounds, groundId) : null,
      booking: null,
    } as unknown as FixtureWithRelations;
    this.rows.set(id, row);
    return row;
  }

  async findById(id: string) {
    return this.rows.get(id) ?? null;
  }

  async update(id: string, data: Record<string, any>): Promise<FixtureWithRelations> {
    const row = { ...this.rows.get(id)! } as any;
    if (data.status) row.status = data.status;
    if (data.round !== undefined) row.round = data.round;
    if (data.matchNumber !== undefined) row.matchNumber = data.matchNumber;
    if (data.scheduledStart) row.scheduledStart = data.scheduledStart;
    if (data.scheduledEnd) row.scheduledEnd = data.scheduledEnd;
    for (const [field, key] of [
      ['homeTeam', 'homeTeamId'],
      ['awayTeam', 'awayTeamId'],
      ['ground', 'groundId'],
    ] as const) {
      const rel = data[field];
      if (!rel) continue;
      if (rel.disconnect) {
        row[key] = null;
        row[field] = null;
      } else if (rel.connect) {
        row[key] = rel.connect.id;
        row[field] = ref(field === 'ground' ? this.grounds : this.teams, rel.connect.id);
      }
    }
    row.updatedAt = new Date();
    this.rows.set(id, row);
    return row;
  }

  async delete(id: string) {
    this.rows.delete(id);
  }

  async list({ where, skip, take }: ListArgs): Promise<[FixtureWithRelations[], number]> {
    const w = where as Record<string, any>;
    const all = [...this.rows.values()].filter((r) => {
      if (w.tournamentId && r.tournamentId !== w.tournamentId) return false;
      if (w.status && r.status !== w.status) return false;
      if (w.round && r.round !== w.round) return false;
      if (w.tournament?.organizerId && this.organizerByTournament[r.tournamentId] !== w.tournament.organizerId)
        return false;
      return true;
    });
    return [all.slice(skip, skip + take), all.length];
  }
}

function buildService(
  opts: {
    teams?: Record<string, TeamSeed>;
    organizerByTournament?: Record<string, string>;
    attachedGroundId?: string;
  } = {},
) {
  const teams = opts.teams ?? {
    t_home: { id: 't_home', name: 'Home XI', tournamentId: 'trn1', managerId: 'mgr_h' },
    t_away: { id: 't_away', name: 'Away XI', tournamentId: 'trn1', managerId: 'mgr_a' },
    t_foreign: { id: 't_foreign', name: 'Outsiders', tournamentId: 'trnX', managerId: 'mgr_f' },
  };
  const grounds = { grd1: { id: 'grd1', name: 'The Oval' } };
  const organizerByTournament = opts.organizerByTournament ?? { trn1: 'org1' };
  const repo = new FakeRepo(teams, grounds, organizerByTournament);
  const prisma = { auditLog: { create: vi.fn(async () => ({})) } } as unknown as PrismaClient;
  const notify = vi.fn(async () => ({}));

  const tournaments = {
    getById: vi.fn(async (id: string) => makeTournament({ id, organizerId: organizerByTournament[id] ?? 'org1' })),
    getPublic: vi.fn(async (id: string) => makeTournament({ id, organizerId: organizerByTournament[id] ?? 'org1' })),
  } as unknown as TournamentService;

  const teamsSvc = {
    getInternal: vi.fn(async (id: string): Promise<PublicTeam> => {
      const t = teams[id];
      if (!t) throw new NotFoundError('Team not found');
      return makeTeam(t);
    }),
  } as unknown as TeamService;

  const groundsSvc = {
    getById: vi.fn(async (id: string) => makeGround(id)),
  } as unknown as GroundService;

  const attach = vi.fn(
    async (_actor, bookingId: string): Promise<PublicBooking> =>
      ({ id: bookingId, groundId: opts.attachedGroundId ?? 'grd1' }) as PublicBooking,
  );
  const sync = vi.fn(async () => {});
  const detach = vi.fn(async () => {});
  const bookings = {
    attachToFixture: attach,
    syncFixtureWindow: sync,
    detachFixture: detach,
  } as unknown as BookingService;

  const service = new FixtureService({
    repo: repo as unknown as FixtureRepository,
    prisma,
    log: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } as never,
    tournaments,
    teams: teamsSvc,
    grounds: groundsSvc,
    bookings,
    notifications: { notify } as unknown as NotificationService,
  });
  return { service, repo, notify, attach, sync, detach };
}

const organizer: AuthUser = { sub: 'org1', email: 'org1@e.com', roles: ['ORGANIZER'] };
const otherOrg: AuthUser = { sub: 'org2', email: 'org2@e.com', roles: ['ORGANIZER'] };
const admin: AuthUser = { sub: 'admin1', email: 'a@e.com', roles: ['PLATFORM_ADMIN'] };
const ctx = { ipAddress: '127.0.0.1', userAgent: 'test' };

// --- tests -----------------------------------------------------------------

describe('FixtureService', () => {
  it('schedules a fixture and notifies both team managers', async () => {
    const h = buildService();
    const f = await h.service.schedule(
      organizer,
      { tournamentId: 'trn1', homeTeamId: 't_home', awayTeamId: 't_away', round: 'Group A', ...slot(9, 12) },
      ctx,
    );
    expect(f.status).toBe('SCHEDULED');
    expect(f.homeTeamId).toBe('t_home');
    expect(f.awayTeamId).toBe('t_away');
    expect(f.homeTeam?.name).toBe('Home XI');
    expect(h.notify).toHaveBeenCalledTimes(2); // one per (distinct) manager
  });

  it('blocks a non-owning organizer from scheduling (403)', async () => {
    const h = buildService();
    await expect(
      h.service.schedule(otherOrg, { tournamentId: 'trn1', ...slot(9, 12) }, ctx),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('admin can schedule in any tournament', async () => {
    const h = buildService();
    const f = await h.service.schedule(admin, { tournamentId: 'trn1', ...slot(9, 12) }, ctx);
    expect(f.status).toBe('SCHEDULED');
  });

  it('rejects a team that is not part of the tournament (400)', async () => {
    const h = buildService();
    await expect(
      h.service.schedule(organizer, { tournamentId: 'trn1', homeTeamId: 't_foreign', ...slot(9, 12) }, ctx),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('rejects a fixture where home and away are the same team (400)', async () => {
    const h = buildService();
    await expect(
      h.service.schedule(
        organizer,
        { tournamentId: 'trn1', homeTeamId: 't_home', awayTeamId: 't_home', ...slot(9, 12) },
        ctx,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('attaches a confirmed booking and derives the fixture ground from it', async () => {
    const h = buildService({ attachedGroundId: 'grd1' });
    const f = await h.service.schedule(organizer, { tournamentId: 'trn1', bookingId: 'bkg1', ...slot(9, 12) }, ctx);
    expect(h.attach).toHaveBeenCalledWith(
      organizer,
      'bkg1',
      f.id,
      expect.any(Date),
      expect.any(Date),
      ctx,
    );
    expect(f.groundId).toBe('grd1');
  });

  it('keeps a linked booking window in sync on reschedule', async () => {
    const h = buildService();
    const f = await h.service.schedule(organizer, { tournamentId: 'trn1', ...slot(9, 12) }, ctx);
    // simulate a booking linked to this fixture
    (h.repo.rows.get(f.id) as any).booking = {
      id: 'bkg1',
      status: 'CONFIRMED',
      startTime: new Date('2026-06-10T09:00:00Z'),
      endTime: new Date('2026-06-10T12:00:00Z'),
    };
    await h.service.update(organizer, f.id, slot(13, 16), ctx);
    expect(h.sync).toHaveBeenCalledTimes(1);
    expect(h.sync).toHaveBeenCalledWith('bkg1', expect.any(Date), expect.any(Date));
  });

  it('does not sync a booking when rescheduling an unlinked fixture', async () => {
    const h = buildService();
    const f = await h.service.schedule(organizer, { tournamentId: 'trn1', ...slot(9, 12) }, ctx);
    await h.service.update(organizer, f.id, slot(13, 16), ctx);
    expect(h.sync).not.toHaveBeenCalled();
  });

  it('refuses to change the ground directly while a booking is linked (409)', async () => {
    const h = buildService();
    const f = await h.service.schedule(organizer, { tournamentId: 'trn1', ...slot(9, 12) }, ctx);
    (h.repo.rows.get(f.id) as any).booking = { id: 'bkg1', status: 'CONFIRMED', startTime: new Date(), endTime: new Date() };
    await expect(h.service.update(organizer, f.id, { groundId: 'grd1' }, ctx)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('walks the status machine: postpone → resume → cancel', async () => {
    const h = buildService();
    const f = await h.service.schedule(organizer, { tournamentId: 'trn1', ...slot(9, 12) }, ctx);
    expect((await h.service.transition(organizer, f.id, 'postpone', ctx)).status).toBe('POSTPONED');
    expect((await h.service.transition(organizer, f.id, 'resume', ctx)).status).toBe('SCHEDULED');
    expect((await h.service.transition(organizer, f.id, 'cancel', ctx)).status).toBe('CANCELLED');
  });

  it('rejects an invalid transition (409)', async () => {
    const h = buildService();
    const f = await h.service.schedule(organizer, { tournamentId: 'trn1', ...slot(9, 12) }, ctx);
    await h.service.transition(organizer, f.id, 'postpone', ctx);
    // POSTPONED cannot be completed directly
    await expect(h.service.transition(organizer, f.id, 'complete', ctx)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('detaches a linked booking when a fixture is cancelled', async () => {
    const h = buildService();
    const f = await h.service.schedule(organizer, { tournamentId: 'trn1', ...slot(9, 12) }, ctx);
    (h.repo.rows.get(f.id) as any).booking = { id: 'bkg1', status: 'CONFIRMED', startTime: new Date(), endTime: new Date() };
    await h.service.transition(organizer, f.id, 'cancel', ctx);
    expect(h.detach).toHaveBeenCalledWith('bkg1');
  });

  it('deletes a fixture and releases its booking', async () => {
    const h = buildService();
    const f = await h.service.schedule(organizer, { tournamentId: 'trn1', ...slot(9, 12) }, ctx);
    (h.repo.rows.get(f.id) as any).booking = { id: 'bkg1', status: 'CONFIRMED', startTime: new Date(), endTime: new Date() };
    await h.service.delete(organizer, f.id, ctx);
    expect(h.detach).toHaveBeenCalledWith('bkg1');
    expect(await h.repo.findById(f.id)).toBeNull();
  });

  it('lists a tournament’s fixtures publicly (404 if the tournament is not public)', async () => {
    const h = buildService();
    await h.service.schedule(organizer, { tournamentId: 'trn1', ...slot(9, 12) }, ctx);
    const page = await h.service.listForTournament('trn1', { page: 1, pageSize: 20 });
    expect(page.total).toBe(1);
  });

  it('lists the organizer’s own fixtures, scoped by tournament ownership (admin sees all)', async () => {
    const h = buildService({ organizerByTournament: { trn1: 'org1', trn2: 'org2' } });
    await h.service.schedule(organizer, { tournamentId: 'trn1', ...slot(9, 12) }, ctx);
    await h.service.schedule(otherOrg, { tournamentId: 'trn2', ...slot(9, 12) }, ctx);

    const mineOrg1 = await h.service.listMine(organizer, { page: 1, pageSize: 20 });
    expect(mineOrg1.total).toBe(1);
    expect(mineOrg1.items[0].tournamentId).toBe('trn1');

    const forAdmin = await h.service.listMine(admin, { page: 1, pageSize: 20 });
    expect(forAdmin.total).toBe(2);
  });
});
