import type { PrismaClient, Prisma, RegistrationStatus } from '@prisma/client';

/** Only non-sensitive player identity is exposed alongside a registration. */
const playerInclude = {
  player: { select: { id: true, firstName: true, lastName: true, email: true } },
} as const;

export type RegistrationWithPlayer = Prisma.RegistrationGetPayload<{ include: typeof playerInclude }>;

export interface ListArgs {
  where: Prisma.RegistrationWhereInput;
  skip: number;
  take: number;
}

/** Data-access layer for registrations. No business rules live here. */
export class RegistrationRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(data: Prisma.RegistrationUncheckedCreateInput): Promise<RegistrationWithPlayer> {
    return this.prisma.registration.create({ data, include: playerInclude });
  }

  findById(id: string): Promise<RegistrationWithPlayer | null> {
    return this.prisma.registration.findUnique({ where: { id }, include: playerInclude });
  }

  /** An outstanding (PENDING or ACTIVE) registration for this player in this tournament. */
  findOutstanding(tournamentId: string, playerId: string): Promise<RegistrationWithPlayer | null> {
    return this.prisma.registration.findFirst({
      where: { tournamentId, playerId, status: { in: ['PENDING', 'ACTIVE'] } },
      include: playerInclude,
    });
  }

  updateStatus(id: string, status: RegistrationStatus): Promise<RegistrationWithPlayer> {
    return this.prisma.registration.update({ where: { id }, data: { status }, include: playerInclude });
  }

  list({ where, skip, take }: ListArgs): Promise<[RegistrationWithPlayer[], number]> {
    return this.prisma.$transaction([
      this.prisma.registration.findMany({
        where,
        skip,
        take,
        include: playerInclude,
        orderBy: { registeredAt: 'asc' },
      }),
      this.prisma.registration.count({ where }),
    ]);
  }
}
