import type { BookingStatus } from './enums.js';

/** Minimal requester identity embedded in a booking (never leaks sensitive fields). */
export interface BookingPerson {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

/** Minimal ground reference embedded in a booking. */
export interface BookingGround {
  id: string;
  name: string;
  ownerId: string;
}

/** API-safe booking representation (dates serialized as ISO strings). */
export interface PublicBooking {
  id: string;
  groundId: string;
  tournamentId: string | null;
  fixtureId: string | null;
  requestedById: string;
  startTime: string; // ISO date-time
  endTime: string; // ISO date-time
  status: BookingStatus;
  createdAt: string; // ISO date-time
  updatedAt: string; // ISO date-time
  ground: BookingGround;
  requestedBy: BookingPerson;
}

export interface PaginatedBookings {
  items: PublicBooking[];
  page: number;
  pageSize: number;
  total: number;
}
