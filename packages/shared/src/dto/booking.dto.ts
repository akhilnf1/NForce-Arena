import { z } from 'zod';
import { BOOKING_STATUSES } from '../types/enums.js';

/**
 * An organizer requests a time slot on a ground. Cross-field ordering
 * (start < end) is enforced on the refinement; the GiST exclusion constraint on
 * overlapping CONFIRMED bookings is the DB backstop at confirm time.
 */
export const createBookingSchema = z
  .object({
    groundId: z.string().uuid(),
    tournamentId: z.string().uuid().optional(),
    startTime: z.coerce.date(),
    endTime: z.coerce.date(),
  })
  .refine((v) => v.startTime < v.endTime, {
    message: 'startTime must be before endTime',
    path: ['endTime'],
  });
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const listBookingsQuerySchema = z.object({
  status: z.enum(BOOKING_STATUSES).optional(),
  groundId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListBookingsQuery = z.infer<typeof listBookingsQuerySchema>;
