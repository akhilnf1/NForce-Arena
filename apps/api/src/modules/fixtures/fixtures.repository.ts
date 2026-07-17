import type { PrismaClient, Prisma } from '@prisma/client';

/** Minimal team / ground / booking refs exposed alongside a fixture. */
const fixtureInclude = {
  homeTeam: { select: { id: true, name: true } },
  awayTeam: { select: { id: true, name: true } },
  ground: { select: { id: true, name: true } },
  booking: { select: { id: true, status: true, startTime: true, endTime: true } },
} as const satisfies Prisma.FixtureInclude;

export type FixtureWithRelations = Prisma.FixtureGetPayload<{ include: typeof fixtureInclude }>;

export interface ListArgs {
  where: Prisma.FixtureWhereInput;
  skip: number;
  take: number;
}

/** Data-access layer for fixtures. No business rules live here. */
export class FixtureRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(data: Prisma.FixtureUncheckedCreateInput): Promise<FixtureWithRelations> {
    return this.prisma.fixture.create({ data, include: fixtureInclude });
  }

  findById(id: string): Promise<FixtureWithRelations | null> {
    return this.prisma.fixture.findUnique({ where: { id }, include: fixtureInclude });
  }

  update(id: string, data: Prisma.FixtureUpdateInput): Promise<FixtureWithRelations> {
    return this.prisma.fixture.update({ where: { id }, data, include: fixtureInclude });
  }

  delete(id: string): Promise<void> {
    return this.prisma.fixture.delete({ where: { id } }).then(() => undefined);
  }

  list({ where, skip, take }: ListArgs): Promise<[FixtureWithRelations[], number]> {
    return this.prisma.$transaction([
      this.prisma.fixture.findMany({
        where,
        skip,
        take,
        include: fixtureInclude,
        orderBy: [{ scheduledStart: 'asc' }, { matchNumber: 'asc' }],
      }),
      this.prisma.fixture.count({ where }),
    ]);
  }
}
