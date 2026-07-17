import type { AssignmentStatus, FixtureStatus, PublicUmpireAssignment, UmpireRole } from '@nforce/shared';
import type { AssignmentWithRelations } from './umpires.repository.js';

/** Convert a Prisma umpire-assignment row (with umpire + fixture refs) into the API-safe shape. */
export function toPublicAssignment(a: AssignmentWithRelations): PublicUmpireAssignment {
  return {
    id: a.id,
    fixtureId: a.fixtureId,
    umpireId: a.umpireId,
    role: a.role as UmpireRole,
    status: a.status as AssignmentStatus,
    startTime: a.startTime.toISOString(),
    endTime: a.endTime.toISOString(),
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
    umpire: {
      id: a.umpire.id,
      firstName: a.umpire.firstName,
      lastName: a.umpire.lastName,
      email: a.umpire.email,
    },
    fixture: a.fixture
      ? {
          id: a.fixture.id,
          tournamentId: a.fixture.tournamentId,
          round: a.fixture.round,
          scheduledStart: a.fixture.scheduledStart.toISOString(),
          scheduledEnd: a.fixture.scheduledEnd.toISOString(),
          status: a.fixture.status as FixtureStatus,
        }
      : null,
  };
}
