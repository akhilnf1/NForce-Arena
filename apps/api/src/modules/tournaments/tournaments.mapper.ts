import type { PublicTournament, TournamentFormat, TournamentStatus } from '@nforce/shared';
import type { TournamentEntity } from './tournaments.repository.js';

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

/** Convert a Prisma tournament row into the API-safe shape (ISO-string dates). */
export function toPublicTournament(t: TournamentEntity): PublicTournament {
  return {
    id: t.id,
    name: t.name,
    description: t.description,
    organizerId: t.organizerId,
    format: t.format as TournamentFormat,
    status: t.status as TournamentStatus,
    startDate: t.startDate.toISOString(),
    endDate: t.endDate.toISOString(),
    registrationOpensAt: iso(t.registrationOpensAt),
    registrationClosesAt: iso(t.registrationClosesAt),
    minAge: t.minAge,
    maxAge: t.maxAge,
    maxTeams: t.maxTeams,
    location: t.location,
    pointsWin: t.pointsWin,
    pointsTie: t.pointsTie,
    pointsNoResult: t.pointsNoResult,
    pointsLoss: t.pointsLoss,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}
