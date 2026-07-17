import type { TournamentFormat, TournamentStatus } from './enums.js';

/** API-safe tournament representation (dates serialized as ISO strings). */
export interface PublicTournament {
  id: string;
  name: string;
  description: string | null;
  organizerId: string;
  format: TournamentFormat;
  status: TournamentStatus;
  startDate: string; // ISO date-time
  endDate: string; // ISO date-time
  registrationOpensAt: string | null;
  registrationClosesAt: string | null;
  minAge: number | null;
  maxAge: number | null;
  maxTeams: number | null;
  location: string | null;
  pointsWin: number;
  pointsTie: number;
  pointsNoResult: number;
  pointsLoss: number;
  createdAt: string; // ISO date-time
  updatedAt: string; // ISO date-time
}

/** Paginated envelope returned by the browse/list endpoint. */
export interface PaginatedTournaments {
  items: PublicTournament[];
  page: number;
  pageSize: number;
  total: number;
}
