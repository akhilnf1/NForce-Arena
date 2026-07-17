import type { PublicRosterEntry, PublicTeam, RosterStatus } from '@nforce/shared';
import type { RosterEntryWithRefs, TeamWithDetails } from './teams.repository.js';

/** A roster row as included within a team (its `team` relation may be absent). */
type RosterRow = Omit<RosterEntryWithRefs, 'team'> & { team?: RosterEntryWithRefs['team'] };

/** Convert a Prisma roster row into the API-safe shape. */
export function toPublicRosterEntry(r: RosterRow): PublicRosterEntry {
  return {
    id: r.id,
    teamId: r.teamId,
    playerId: r.playerId,
    jerseyNumber: r.jerseyNumber,
    status: r.status as RosterStatus,
    invitedAt: r.invitedAt.toISOString(),
    joinedAt: r.joinedAt ? r.joinedAt.toISOString() : null,
    player: {
      id: r.player.id,
      firstName: r.player.firstName,
      lastName: r.player.lastName,
      email: r.player.email,
    },
    ...(r.team ? { team: { id: r.team.id, name: r.team.name } } : {}),
  };
}

/** Convert a Prisma team row (with manager + roster) into the API-safe shape. */
export function toPublicTeam(t: TeamWithDetails): PublicTeam {
  return {
    id: t.id,
    name: t.name,
    tournamentId: t.tournamentId,
    managerId: t.managerId,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    manager: {
      id: t.manager.id,
      firstName: t.manager.firstName,
      lastName: t.manager.lastName,
      email: t.manager.email,
    },
    roster: t.roster.map(toPublicRosterEntry),
  };
}
