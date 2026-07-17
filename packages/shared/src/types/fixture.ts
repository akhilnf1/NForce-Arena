import type { BookingStatus, FixtureStatus } from './enums.js';

/** Minimal team reference embedded in a fixture (home/away). */
export interface FixtureTeamRef {
  id: string;
  name: string;
}

/** Minimal ground reference embedded in a fixture. */
export interface FixtureGroundRef {
  id: string;
  name: string;
}

/** Minimal booking reference embedded in a fixture (the reserved slot it sits on). */
export interface FixtureBookingRef {
  id: string;
  status: BookingStatus;
  startTime: string; // ISO date-time
  endTime: string; // ISO date-time
}

/** API-safe fixture representation (dates serialized as ISO strings). */
export interface PublicFixture {
  id: string;
  tournamentId: string;
  homeTeamId: string | null;
  awayTeamId: string | null;
  groundId: string | null;
  round: string | null;
  matchNumber: number | null;
  scheduledStart: string; // ISO date-time
  scheduledEnd: string; // ISO date-time
  status: FixtureStatus;
  createdAt: string; // ISO date-time
  updatedAt: string; // ISO date-time
  homeTeam: FixtureTeamRef | null;
  awayTeam: FixtureTeamRef | null;
  ground: FixtureGroundRef | null;
  booking: FixtureBookingRef | null;
}

export interface PaginatedFixtures {
  items: PublicFixture[];
  page: number;
  pageSize: number;
  total: number;
}
