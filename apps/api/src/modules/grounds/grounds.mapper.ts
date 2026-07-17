import type { GroundStatus, PublicGround } from '@nforce/shared';
import type { GroundWithOwner } from './grounds.repository.js';

/** Convert a Prisma ground row (with owner) into the API-safe shape. */
export function toPublicGround(g: GroundWithOwner): PublicGround {
  return {
    id: g.id,
    ownerId: g.ownerId,
    name: g.name,
    address: g.address,
    capacity: g.capacity,
    pitchType: g.pitchType,
    status: g.status as GroundStatus,
    createdAt: g.createdAt.toISOString(),
    updatedAt: g.updatedAt.toISOString(),
    owner: {
      id: g.owner.id,
      firstName: g.owner.firstName,
      lastName: g.owner.lastName,
      email: g.owner.email,
    },
  };
}
