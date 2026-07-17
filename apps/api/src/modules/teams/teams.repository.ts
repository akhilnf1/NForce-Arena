import type { PrismaClient, Prisma, RosterStatus } from '@prisma/client';

/** Only non-sensitive identity is exposed for a team's manager. */
const managerSelect = {
  manager: { select: { id: true, firstName: true, lastName: true, email: true } },
} as const;

/** Roster entries carry minimal player identity; team is added on player-centric views. */
const rosterPlayerSelect = {
  player: { select: { id: true, firstName: true, lastName: true, email: true } },
} as const;

const teamInclude = {
  ...managerSelect,
  roster: { include: rosterPlayerSelect, orderBy: { invitedAt: 'asc' } },
} as const satisfies Prisma.TeamInclude;

const rosterInclude = {
  ...rosterPlayerSelect,
  team: { select: { id: true, name: true } },
} as const satisfies Prisma.TeamRosterInclude;

export type TeamWithDetails = Prisma.TeamGetPayload<{ include: typeof teamInclude }>;
export type RosterEntryWithRefs = Prisma.TeamRosterGetPayload<{ include: typeof rosterInclude }>;

export interface ListArgs {
  where: Prisma.TeamWhereInput;
  skip: number;
  take: number;
}

/** Data-access layer for teams and their rosters. No business rules live here. */
export class TeamRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(data: Prisma.TeamUncheckedCreateInput): Promise<TeamWithDetails> {
    return this.prisma.team.create({ data, include: teamInclude });
  }

  findById(id: string): Promise<TeamWithDetails | null> {
    return this.prisma.team.findUnique({ where: { id }, include: teamInclude });
  }

  update(id: string, data: Prisma.TeamUpdateInput): Promise<TeamWithDetails> {
    return this.prisma.team.update({ where: { id }, data, include: teamInclude });
  }

  delete(id: string): Promise<void> {
    return this.prisma.team.delete({ where: { id } }).then(() => undefined);
  }

  list({ where, skip, take }: ListArgs): Promise<[TeamWithDetails[], number]> {
    return this.prisma.$transaction([
      this.prisma.team.findMany({ where, skip, take, include: teamInclude, orderBy: { createdAt: 'desc' } }),
      this.prisma.team.count({ where }),
    ]);
  }

  // --- roster ---

  findRosterEntry(teamId: string, playerId: string): Promise<RosterEntryWithRefs | null> {
    return this.prisma.teamRoster.findUnique({
      where: { teamId_playerId: { teamId, playerId } },
      include: rosterInclude,
    });
  }

  findRosterById(id: string): Promise<RosterEntryWithRefs | null> {
    return this.prisma.teamRoster.findUnique({ where: { id }, include: rosterInclude });
  }

  createRosterEntry(data: Prisma.TeamRosterUncheckedCreateInput): Promise<RosterEntryWithRefs> {
    return this.prisma.teamRoster.create({ data, include: rosterInclude });
  }

  updateRosterEntry(id: string, data: Prisma.TeamRosterUpdateInput): Promise<RosterEntryWithRefs> {
    return this.prisma.teamRoster.update({ where: { id }, data, include: rosterInclude });
  }

  listRoster(args: {
    where: Prisma.TeamRosterWhereInput;
    skip: number;
    take: number;
  }): Promise<[RosterEntryWithRefs[], number]> {
    return this.prisma.$transaction([
      this.prisma.teamRoster.findMany({
        where: args.where,
        skip: args.skip,
        take: args.take,
        include: rosterInclude,
        orderBy: { invitedAt: 'desc' },
      }),
      this.prisma.teamRoster.count({ where: args.where }),
    ]);
  }
}

export type { RosterStatus };
