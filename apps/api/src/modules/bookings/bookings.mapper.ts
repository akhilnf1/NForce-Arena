import type { BookingStatus, PublicBooking } from '@nforce/shared';
import type { BookingWithRelations } from './bookings.repository.js';

/** Convert a Prisma booking row (with ground + requester) into the API-safe shape. */
export function toPublicBooking(b: BookingWithRelations): PublicBooking {
  return {
    id: b.id,
    groundId: b.groundId,
    tournamentId: b.tournamentId,
    fixtureId: b.fixtureId,
    requestedById: b.requestedById,
    startTime: b.startTime.toISOString(),
    endTime: b.endTime.toISOString(),
    status: b.status as BookingStatus,
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
    ground: {
      id: b.ground.id,
      name: b.ground.name,
      ownerId: b.ground.ownerId,
    },
    requestedBy: {
      id: b.requestedBy.id,
      firstName: b.requestedBy.firstName,
      lastName: b.requestedBy.lastName,
      email: b.requestedBy.email,
    },
  };
}
