import { z } from 'zod';
import { FIXTURE_STATUSES } from '../types/enums.js';

/** Organizer actions that drive the fixture status machine. */
export const FIXTURE_TRANSITIONS = ['postpone', 'resume', 'complete', 'cancel'] as const;
export type FixtureTransition = (typeof FIXTURE_TRANSITIONS)[number];

// Reusable field schemas ------------------------------------------------------

const roundSchema = z.string().trim().min(1).max(120);
const matchNumberSchema = z.coerce.number().int().min(1).max(100_000);

/**
 * An organizer schedules a match within their tournament. A fixture may sit on a
 * CONFIRMED ground booking (`bookingId`), which supplies the ground; otherwise a
 * `groundId` may be set directly. Teams are optional so a slot can be pencilled in
 * before the pairing is known. Cross-field ordering (start < end) and the
 * distinct-teams rule are enforced on the refinement.
 */
export const createFixtureSchema = z
  .object({
    tournamentId: z.string().uuid(),
    homeTeamId: z.string().uuid().optional(),
    awayTeamId: z.string().uuid().optional(),
    groundId: z.string().uuid().optional(),
    bookingId: z.string().uuid().optional(),
    round: roundSchema.optional(),
    matchNumber: matchNumberSchema.optional(),
    scheduledStart: z.coerce.date(),
    scheduledEnd: z.coerce.date(),
  })
  .refine((v) => v.scheduledStart < v.scheduledEnd, {
    message: 'scheduledStart must be before scheduledEnd',
    path: ['scheduledEnd'],
  })
  .refine((v) => !(v.homeTeamId && v.awayTeamId) || v.homeTeamId !== v.awayTeamId, {
    message: 'home and away teams must differ',
    path: ['awayTeamId'],
  });
export type CreateFixtureInput = z.infer<typeof createFixtureSchema>;

/**
 * Reschedule / edit. All fields optional; nullable ones (teams, ground, booking,
 * round, matchNumber) may be cleared. Ordering and distinct-teams are validated
 * only when both sides of the pair are present in the payload.
 */
export const updateFixtureSchema = z
  .object({
    homeTeamId: z.string().uuid().nullable(),
    awayTeamId: z.string().uuid().nullable(),
    groundId: z.string().uuid().nullable(),
    bookingId: z.string().uuid().nullable(),
    round: roundSchema.nullable(),
    matchNumber: matchNumberSchema.nullable(),
    scheduledStart: z.coerce.date(),
    scheduledEnd: z.coerce.date(),
  })
  .partial()
  .refine(
    (v) => !(v.scheduledStart instanceof Date && v.scheduledEnd instanceof Date) || v.scheduledStart < v.scheduledEnd,
    { message: 'scheduledStart must be before scheduledEnd', path: ['scheduledEnd'] },
  )
  .refine((v) => !(v.homeTeamId && v.awayTeamId) || v.homeTeamId !== v.awayTeamId, {
    message: 'home and away teams must differ',
    path: ['awayTeamId'],
  });
export type UpdateFixtureInput = z.infer<typeof updateFixtureSchema>;

export const transitionFixtureSchema = z.object({
  action: z.enum(FIXTURE_TRANSITIONS),
});
export type TransitionFixtureInput = z.infer<typeof transitionFixtureSchema>;

export const listFixturesQuerySchema = z.object({
  tournamentId: z.string().uuid().optional(),
  status: z.enum(FIXTURE_STATUSES).optional(),
  round: roundSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListFixturesQuery = z.infer<typeof listFixturesQuerySchema>;
