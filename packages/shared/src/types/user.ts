import type { RoleName } from './enums.js';

/** Safe user representation returned by the API (never includes passwordHash). */
export interface PublicUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  dateOfBirth: string | null; // ISO date
  emailVerified: boolean;
  roles: RoleName[];
  createdAt: string; // ISO date-time
}

export interface AuthResponse {
  accessToken: string;
  user: PublicUser;
}
