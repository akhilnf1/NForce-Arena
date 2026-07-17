import type { BookingStatus, FixtureStatus, PublicFixture } from '@nforce/shared';
import type { FixtureWithRelations } from './fixtures.repository.js';

/** Convert a Prisma fixture row (with team/ground/booking refs) into the API-safe shape. */
export function toPublicFixture(f: FixtureWithRelations): PublicFixture {
  return {
    id: f.id,
    tournamentId: f.tournamentId,
    homeTeamId: f.homeTeamId,
    awayTeamId: f.awayTeamId,
    groundId: f.groundId,
    round: f.round,
    matchNumber: f.matchNumber,
    scheduledStart: f.scheduledStart.toISOString(),
    scheduledEnd: f.scheduledEnd.toISOString(),
    status: f.status as FixtureStatus,
    createdAt: f.createdAt.toISOString(),
    updatedAt: f.updatedAt.toISOString(),
    homeTeam: f.homeTeam ? { id: f.homeTeam.id, name: f.homeTeam.name } : null,
    awayTeam: f.awayTeam ? { id: f.awayTeam.id, name: f.awayTeam.name } : null,
    ground: f.ground ? { id: f.ground.id, name: f.ground.name } : null,
    booking: f.booking
      ? {
          id: f.booking.id,
          status: f.booking.status as BookingStatus,
          startTime: f.booking.startTime.toISOString(),
          endTime: f.booking.endTime.toISOString(),
        }
      : null,
  };
}
