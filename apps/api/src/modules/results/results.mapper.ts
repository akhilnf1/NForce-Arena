import type { Prisma } from '@prisma/client';
import type { PublicResult, PublicStanding, ResultOutcome } from '@nforce/shared';
import type { ResultEntity, StandingWithTeam } from './results.repository.js';

/** Prisma Decimal | null → number | null. */
function decToNum(d: Prisma.Decimal | null): number | null {
  return d === null ? null : Number(d);
}

/** Convert a Prisma result row into the API-safe shape (Decimals → numbers). */
export function toPublicResult(r: ResultEntity): PublicResult {
  return {
    id: r.id,
    fixtureId: r.fixtureId,
    winnerTeamId: r.winnerTeamId,
    outcome: r.outcome as ResultOutcome,
    homeRuns: r.homeRuns,
    homeWickets: r.homeWickets,
    homeOvers: decToNum(r.homeOvers),
    awayRuns: r.awayRuns,
    awayWickets: r.awayWickets,
    awayOvers: decToNum(r.awayOvers),
    manOfMatch: r.manOfMatch,
    summary: r.summary,
    enteredById: r.enteredById,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

/** Convert a Prisma standings row (with team ref) into the API-safe shape. */
export function toPublicStanding(s: StandingWithTeam): PublicStanding {
  return {
    id: s.id,
    tournamentId: s.tournamentId,
    teamId: s.teamId,
    played: s.played,
    won: s.won,
    lost: s.lost,
    tied: s.tied,
    noResult: s.noResult,
    points: s.points,
    netRunRate: decToNum(s.netRunRate),
    rank: s.rank,
    team: { id: s.team.id, name: s.team.name },
  };
}
