import type { PrismaClient, Prisma } from '@prisma/client';

/** Only non-sensitive identity is exposed for a ground's owner. */
const groundInclude = {
  owner: { select: { id: true, firstName: true, lastName: true, email: true } },
} as const satisfies Prisma.GroundInclude;

export type GroundWithOwner = Prisma.GroundGetPayload<{ include: typeof groundInclude }>;

export interface ListArgs {
  where: Prisma.GroundWhereInput;
  skip: number;
  take: number;
}

/** Data-access layer for grounds. No business rules live here. */
export class GroundRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(data: Prisma.GroundUncheckedCreateInput): Promise<GroundWithOwner> {
    return this.prisma.ground.create({ data, include: groundInclude });
  }

  findById(id: string): Promise<GroundWithOwner | null> {
    return this.prisma.ground.findUnique({ where: { id }, include: groundInclude });
  }

  update(id: string, data: Prisma.GroundUpdateInput): Promise<GroundWithOwner> {
    return this.prisma.ground.update({ where: { id }, data, include: groundInclude });
  }

  delete(id: string): Promise<void> {
    return this.prisma.ground.delete({ where: { id } }).then(() => undefined);
  }

  /** Paginated list; returns the page rows and the total match count. */
  list({ where, skip, take }: ListArgs): Promise<[GroundWithOwner[], number]> {
    return this.prisma.$transaction([
      this.prisma.ground.findMany({ where, skip, take, include: groundInclude, orderBy: { name: 'asc' } }),
      this.prisma.ground.count({ where }),
    ]);
  }
}
