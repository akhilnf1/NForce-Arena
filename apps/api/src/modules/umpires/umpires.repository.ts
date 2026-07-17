import type { PrismaClient, Prisma, UmpireRole, AssignmentStatus } from '@prisma/client';

/** Minimal umpire + fixture refs exposed alongside an assignment. */
const assignmentInclude = {
  umpire: { select: { id: true, firstName: true, lastName: true, email: true } },
  fixture: {
    select: { id: true, tournamentId: true, round: true, scheduledStart: true, scheduledEnd: true, status: true },
  },
} as const satisfies Prisma.UmpireAssignmentInclude;

export type AssignmentWithRelations = Prisma.UmpireAssignmentGetPayload<{ include: typeof assignmentInclude }>;

export interface ListArgs {
  where: Prisma.UmpireAssignmentWhereInput;
  skip: number;
  take: number;
}

/** Data-access layer for umpire assignments. No business rules live here. */
export class UmpireRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(data: Prisma.UmpireAssignmentUncheckedCreateInput): Promise<AssignmentWithRelations> {
    return this.prisma.umpireAssignment.create({ data, include: assignmentInclude });
  }

  findById(id: string): Promise<AssignmentWithRelations | null> {
    return this.prisma.umpireAssignment.findUnique({ where: { id }, include: assignmentInclude });
  }

  /** The single assignment occupying a fixture's role slot (@@unique([fixtureId, role])). */
  findByFixtureAndRole(fixtureId: string, role: UmpireRole): Promise<AssignmentWithRelations | null> {
    return this.prisma.umpireAssignment.findUnique({
      where: { fixtureId_role: { fixtureId, role } },
      include: assignmentInclude,
    });
  }

  updateStatus(id: string, status: AssignmentStatus): Promise<AssignmentWithRelations> {
    return this.prisma.umpireAssignment.update({ where: { id }, data: { status }, include: assignmentInclude });
  }

  /** Reuse a freed (DECLINED/WITHDRAWN) slot row for a new applicant/assignment. */
  reassign(
    id: string,
    data: { umpireId: string; status: AssignmentStatus; startTime: Date; endTime: Date },
  ): Promise<AssignmentWithRelations> {
    return this.prisma.umpireAssignment.update({ where: { id }, data, include: assignmentInclude });
  }

  /**
   * An ACCEPTED assignment for the same umpire whose half-open [start, end) range
   * overlaps the given slot. Mirrors the GiST exclusion constraint (the DB backstop)
   * so the service can reject with a friendly message pre-write.
   */
  findOverlappingAccepted(
    umpireId: string,
    startTime: Date,
    endTime: Date,
    excludeId?: string,
  ): Promise<AssignmentWithRelations | null> {
    return this.prisma.umpireAssignment.findFirst({
      where: {
        umpireId,
        status: 'ACCEPTED',
        startTime: { lt: endTime },
        endTime: { gt: startTime },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      include: assignmentInclude,
    });
  }

  /** Live (APPLIED/ACCEPTED) assignments for a fixture — used by the fixture-sync hooks. */
  findActiveByFixture(fixtureId: string): Promise<AssignmentWithRelations[]> {
    return this.prisma.umpireAssignment.findMany({
      where: { fixtureId, status: { in: ['APPLIED', 'ACCEPTED'] } },
      include: assignmentInclude,
    });
  }

  /** Keep denormalized windows aligned with the fixture on a reschedule. */
  updateWindowForFixture(fixtureId: string, startTime: Date, endTime: Date): Promise<Prisma.BatchPayload> {
    return this.prisma.umpireAssignment.updateMany({
      where: { fixtureId, status: { in: ['APPLIED', 'ACCEPTED'] } },
      data: { startTime, endTime },
    });
  }

  /** Free a fixture's live assignments (→ WITHDRAWN) when the fixture is cancelled. */
  releaseActiveForFixture(fixtureId: string): Promise<Prisma.BatchPayload> {
    return this.prisma.umpireAssignment.updateMany({
      where: { fixtureId, status: { in: ['APPLIED', 'ACCEPTED'] } },
      data: { status: 'WITHDRAWN' },
    });
  }

  list({ where, skip, take }: ListArgs): Promise<[AssignmentWithRelations[], number]> {
    return this.prisma.$transaction([
      this.prisma.umpireAssignment.findMany({
        where,
        skip,
        take,
        include: assignmentInclude,
        orderBy: { startTime: 'asc' },
      }),
      this.prisma.umpireAssignment.count({ where }),
    ]);
  }
}
