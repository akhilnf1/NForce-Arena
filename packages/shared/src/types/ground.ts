import type { GroundStatus } from './enums.js';

/** Minimal identity embedded in ground payloads (never leaks sensitive fields). */
export interface GroundPerson {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

/** API-safe ground representation (dates serialized as ISO strings). */
export interface PublicGround {
  id: string;
  ownerId: string;
  name: string;
  address: string | null;
  capacity: number | null;
  pitchType: string | null;
  status: GroundStatus;
  createdAt: string; // ISO date-time
  updatedAt: string; // ISO date-time
  owner: GroundPerson;
}

/** Paginated envelope returned by the browse/list endpoints. */
export interface PaginatedGrounds {
  items: PublicGround[];
  page: number;
  pageSize: number;
  total: number;
}
