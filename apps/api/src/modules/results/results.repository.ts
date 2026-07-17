import type { PrismaClient, Prisma } from '@prisma/client';

export type ResultEntity = Prisma.ResultGetPayload<object>;

/** A tournament's results joined to the minimal fixture info needed to recompute standings. */
export type ResultForStandings = Prisma.ResultGetPayload<{
  select: {
    outcome: true;
    winnerTeamId: true;
    homeRuns: true;
    homeOvers: true;
    awayRuns: true;
    awayOvers: true;
    fixture: { select: { homeTeamId: true; awayTeamId: true } };
  };
}>;

/** Minimal team ref embedded in a standings row. */
const standingInclude = {
  team: { select: { id: true, name: true } },
} as const satisfies Prisma.StandingInclude;

export type StandingWithTeam = Prisma.StandingGetPayload<{ include: typeof standingInclude }>;

/** A computed standings row ready to persist (tournamentId is supplied by the repo). */
export interface StandingRow {
  teamId: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  noResult: number;
  points: number;
  netRunRate: number | null;
  rank: number | null;
}

/** Data-access layer for results + standings. No business rules live here. */
export class ResultRepository {
  constructor(private readonly prisma: PrismaClient) {}

  findByFixture(fixtureId: string): Promise<ResultEntity | null> {
    return this.prisma.result.findUnique({ where: { fixtureId } });
  }

  /** Create or update the single result for a fixture (@@unique fixtureId). */
  upsert(fixtureId: string, data: Omit<Prisma.ResultUncheckedCreateInput, 'fixtureId'>): Promise<ResultEntity> {
    const { enteredById, ...rest } = data;
    return this.prisma.result.upsert({
      where: { fixtureId },
      create: { fixtureId, enteredById, ...rest },
      update: { enteredById, ...rest },
    });
  }

  /** All results in a tournament, with the fixture's team ids — the recompute input. */
  findForTournament(tournamentId: string): Promise<ResultForStandings[]> {
    return this.prisma.result.findMany({
      where: { fixture: { tournamentId } },
      select: {
        outcome: true,
        winnerTeamId: true,
        homeRuns: true,
        homeOvers: true,
        awayRuns: true,
        awayOvers: true,
        fixture: { select: { homeTeamId: true, awayTeamId: true } },
      },
    });
  }

  /**
   * Replace a tournament's standings wholesale, in one transaction. Recomputing
   * from scratch (delete + recreate) keeps the "standings always recomputed"
   * invariant with no risk of stale rows.
   */
  replaceStandings(tournamentId: string, rows: StandingRow[]): Promise<unknown> {
    return this.prisma.$transaction([
      this.prisma.standing.deleteMany({ where: { tournamentId } }),
      this.prisma.standing.createMany({ data: rows.map((r) => ({ tournamentId, ...r })) }),
    ]);
  }

  listStandings(tournamentId: string): Promise<StandingWithTeam[]> {
    return this.prisma.standing.findMany({
      where: { tournamentId },
      include: standingInclude,
      orderBy: [{ rank: 'asc' }, { points: 'desc' }],
    });
  }
}
