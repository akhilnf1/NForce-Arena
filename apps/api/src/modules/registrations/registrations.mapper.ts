import type { PublicRegistration, RegistrationStatus } from '@nforce/shared';
import type { RegistrationWithPlayer } from './registrations.repository.js';

/** Convert a Prisma registration row into the API-safe shape. */
export function toPublicRegistration(r: RegistrationWithPlayer): PublicRegistration {
  return {
    id: r.id,
    tournamentId: r.tournamentId,
    playerId: r.playerId,
    teamId: r.teamId,
    status: r.status as RegistrationStatus,
    registeredAt: r.registeredAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    player: {
      id: r.player.id,
      firstName: r.player.firstName,
      lastName: r.player.lastName,
      email: r.player.email,
    },
  };
}
