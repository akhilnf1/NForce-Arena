import type { PrismaClient, Prisma, BookingStatus } from '@prisma/client';

/** Minimal ground + requester identity exposed alongside a booking. */
const bookingInclude = {
  ground: { select: { id: true, name: true, ownerId: true } },
  requestedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
} as const satisfies Prisma.GroundBookingInclude;

export type BookingWithRelations = Prisma.GroundBookingGetPayload<{ include: typeof bookingInclude }>;

export interface ListArgs {
  where: Prisma.GroundBookingWhereInput;
  skip: number;
  take: number;
}

/** Data-access layer for ground bookings. No business rules live here. */
export class BookingRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(data: Prisma.GroundBookingUncheckedCreateInput): Promise<BookingWithRelations> {
    return this.prisma.groundBooking.create({ data, include: bookingInclude });
  }

  findById(id: string): Promise<BookingWithRelations | null> {
    return this.prisma.groundBooking.findUnique({ where: { id }, include: bookingInclude });
  }

  updateStatus(id: string, status: BookingStatus): Promise<BookingWithRelations> {
    return this.prisma.groundBooking.update({ where: { id }, data: { status }, include: bookingInclude });
  }

  /** Dedicate a confirmed booking to a fixture and align its reserved window. */
  linkFixture(id: string, fixtureId: string, startTime: Date, endTime: Date): Promise<BookingWithRelations> {
    return this.prisma.groundBooking.update({
      where: { id },
      data: { fixtureId, startTime, endTime },
      include: bookingInclude,
    });
  }

  /** Keep a linked booking's window in sync with its fixture on a reschedule. */
  updateWindow(id: string, startTime: Date, endTime: Date): Promise<BookingWithRelations> {
    return this.prisma.groundBooking.update({
      where: { id },
      data: { startTime, endTime },
      include: bookingInclude,
    });
  }

  /** Release a booking from its fixture (the slot stays CONFIRMED, just unlinked). */
  clearFixture(id: string): Promise<BookingWithRelations> {
    return this.prisma.groundBooking.update({
      where: { id },
      data: { fixtureId: null },
      include: bookingInclude,
    });
  }

  /**
   * A CONFIRMED booking on the same ground whose half-open [start, end) range
   * overlaps the given slot. Mirrors the GiST exclusion constraint (the DB
   * backstop) so the service can reject with a friendly message pre-write.
   */
  findOverlappingConfirmed(
    groundId: string,
    startTime: Date,
    endTime: Date,
    excludeId?: string,
  ): Promise<BookingWithRelations | null> {
    return this.prisma.groundBooking.findFirst({
      where: {
        groundId,
        status: 'CONFIRMED',
        startTime: { lt: endTime },
        endTime: { gt: startTime },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      include: bookingInclude,
    });
  }

  list({ where, skip, take }: ListArgs): Promise<[BookingWithRelations[], number]> {
    return this.prisma.$transaction([
      this.prisma.groundBooking.findMany({
        where,
        skip,
        take,
        include: bookingInclude,
        orderBy: { startTime: 'asc' },
      }),
      this.prisma.groundBooking.count({ where }),
    ]);
  }
}
