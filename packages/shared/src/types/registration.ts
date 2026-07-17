import type { RegistrationStatus } from './enums.js';

/** Minimal player identity embedded in a registration (never leaks sensitive fields). */
export interface RegistrationPlayer {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

/** API-safe registration representation (dates serialized as ISO strings). */
export interface PublicRegistration {
  id: string;
  tournamentId: string;
  playerId: string;
  teamId: string | null;
  status: RegistrationStatus;
  registeredAt: string; // ISO date-time
  createdAt: string; // ISO date-time
  updatedAt: string; // ISO date-time
  player: RegistrationPlayer;
}

export interface PaginatedRegistrations {
  items: PublicRegistration[];
  page: number;
  pageSize: number;
  total: number;
}
