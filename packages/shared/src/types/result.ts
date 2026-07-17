import type { ResultOutcome } from './enums.js';

/** API-safe fixture-result representation (a team-level summary, not ball-by-ball). */
export interface PublicResult {
  id: string;
  fixtureId: string;
  winnerTeamId: string | null;
  outcome: ResultOutcome;
  homeRuns: number | null;
  homeWickets: number | null;
  homeOvers: number | null;
  awayRuns: number | null;
  awayWickets: number | null;
  awayOvers: number | null;
  manOfMatch: string | null;
  summary: string | null;
  enteredById: string;
  createdAt: string; // ISO date-time
  updatedAt: string; // ISO date-time
}

/** Minimal team reference embedded in a standings row. */
export interface StandingTeamRef {
  id: string;
  name: string;
}

/** API-safe standings row (recomputed from results on every result entry). */
export interface PublicStanding {
  id: string;
  tournamentId: string;
  teamId: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  noResult: number;
  points: number;
  netRunRate: number | null;
  rank: number | null;
  team: StandingTeamRef;
}

export interface TournamentStandings {
  tournamentId: string;
  items: PublicStanding[];
}
