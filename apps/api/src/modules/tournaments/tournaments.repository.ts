import type { PrismaClient, Prisma, Tournament } from '@prisma/client';

/** A tournament row with no relations loaded — the shape the public mapper needs. */
export type TournamentEntity = Tournament;

export interface ListArgs {
  where: Prisma.TournamentWhereInput;
  skip: number;
  take: number;
}

/** Data-access layer for tournaments. No business rules live here. */
export class TournamentRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(data: Prisma.TournamentUncheckedCreateInput): Promise<TournamentEntity> {
    return this.prisma.tournament.create({ data });
  }

  findById(id: string): Promise<TournamentEntity | null> {
    return this.prisma.tournament.findUnique({ where: { id } });
  }

  update(id: string, data: Prisma.TournamentUpdateInput): Promise<TournamentEntity> {
    return this.prisma.tournament.update({ where: { id }, data });
  }

  delete(id: string): Promise<void> {
    return this.prisma.tournament.delete({ where: { id } }).then(() => undefined);
  }

  /** Paginated list; returns the page rows and the total match count. */
  list({ where, skip, take }: ListArgs): Promise<[TournamentEntity[], number]> {
    return this.prisma.$transaction([
      this.prisma.tournament.findMany({ where, skip, take, orderBy: { startDate: 'asc' } }),
      this.prisma.tournament.count({ where }),
    ]);
  }
}
