import type { AssignmentStatus, FixtureStatus, UmpireRole } from './enums.js';

/** Minimal umpire identity embedded in an assignment (never leaks sensitive fields). */
export interface UmpirePerson {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

/** Minimal fixture reference embedded in an assignment. */
export interface AssignmentFixtureRef {
  id: string;
  tournamentId: string;
  round: string | null;
  scheduledStart: string; // ISO date-time
  scheduledEnd: string; // ISO date-time
  status: FixtureStatus;
}

/** API-safe umpire-assignment representation (dates serialized as ISO strings). */
export interface PublicUmpireAssignment {
  id: string;
  fixtureId: string;
  umpireId: string;
  role: UmpireRole;
  status: AssignmentStatus;
  startTime: string; // ISO date-time — denormalized from the fixture
  endTime: string; // ISO date-time — denormalized from the fixture
  createdAt: string; // ISO date-time
  updatedAt: string; // ISO date-time
  umpire: UmpirePerson;
  fixture: AssignmentFixtureRef | null;
}

export interface PaginatedUmpireAssignments {
  items: PublicUmpireAssignment[];
  page: number;
  pageSize: number;
  total: number;
}
