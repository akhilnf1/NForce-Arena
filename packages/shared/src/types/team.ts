import type { RosterStatus } from './enums.js';

/** Minimal identity embedded in team/roster payloads (never leaks sensitive fields). */
export interface TeamPerson {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

/** API-safe roster entry (dates serialized as ISO strings). */
export interface PublicRosterEntry {
  id: string;
  teamId: string;
  playerId: string;
  jerseyNumber: number | null;
  status: RosterStatus;
  invitedAt: string; // ISO date-time
  joinedAt: string | null; // ISO date-time
  player: TeamPerson;
  /** Populated on player-centric views (e.g. "my invitations"); omitted within a team. */
  team?: { id: string; name: string };
}

/** API-safe team representation, including its current roster. */
export interface PublicTeam {
  id: string;
  name: string;
  tournamentId: string | null;
  managerId: string;
  createdAt: string; // ISO date-time
  updatedAt: string; // ISO date-time
  manager: TeamPerson;
  roster: PublicRosterEntry[];
}

export interface PaginatedTeams {
  items: PublicTeam[];
  page: number;
  pageSize: number;
  total: number;
}
