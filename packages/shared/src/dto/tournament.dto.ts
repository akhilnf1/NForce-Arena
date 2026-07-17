import { z } from 'zod';
import { TOURNAMENT_FORMATS, TOURNAMENT_STATUSES } from '../types/enums.js';

/** Organizer actions that drive the tournament status machine. */
export const TOURNAMENT_TRANSITIONS = [
  'publish',
  'openRegistration',
  'closeRegistration',
  'start',
  'complete',
  'cancel',
] as const;
export type TournamentTransition = (typeof TOURNAMENT_TRANSITIONS)[number];

// Reusable field schemas ------------------------------------------------------

const nameSchema = z.string().trim().min(1).max(160);
const descriptionSchema = z.string().trim().max(5_000);
const locationSchema = z.string().trim().max(200);
const ageSchema = z.coerce.number().int().min(0).max(120);
const pointsSchema = z.coerce.number().int().min(0).max(100);

/**
 * Shared validation for the tournament body. Cross-field rules (date ordering,
 * age bounds, registration window) are enforced on the create/update refinements.
 */
const tournamentFields = {
  name: nameSchema,
  description: descriptionSchema.optional(),
  format: z.enum(TOURNAMENT_FORMATS).default('LEAGUE'),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  registrationOpensAt: z.coerce.date().optional(),
  registrationClosesAt: z.coerce.date().optional(),
  minAge: ageSchema.optional(),
  maxAge: ageSchema.optional(),
  maxTeams: z.coerce.number().int().min(2).max(1_000).optional(),
  location: locationSchema.optional(),
  pointsWin: pointsSchema.default(2),
  pointsTie: pointsSchema.default(1),
  pointsNoResult: pointsSchema.default(1),
  pointsLoss: pointsSchema.default(0),
};

/** Cross-field invariants applied to both create and update payloads. */
function refineTournament<T extends z.ZodTypeAny>(schema: T): z.ZodEffects<T> {
  return schema
    .refine(
      (v: Record<string, unknown>) =>
        !(v.startDate instanceof Date && v.endDate instanceof Date) || v.startDate < v.endDate,
      { message: 'startDate must be before endDate', path: ['endDate'] },
    )
    .refine(
      (v: Record<string, unknown>) =>
        !(typeof v.minAge === 'number' && typeof v.maxAge === 'number') || v.minAge <= v.maxAge,
      { message: 'minAge must be less than or equal to maxAge', path: ['maxAge'] },
    )
    .refine(
      (v: Record<string, unknown>) =>
        !(v.registrationOpensAt instanceof Date && v.registrationClosesAt instanceof Date) ||
        v.registrationOpensAt < v.registrationClosesAt,
      { message: 'registrationOpensAt must be before registrationClosesAt', path: ['registrationClosesAt'] },
    )
    .refine(
      (v: Record<string, unknown>) =>
        !(v.registrationClosesAt instanceof Date && v.startDate instanceof Date) ||
        v.registrationClosesAt <= v.startDate,
      { message: 'registration must close on or before the tournament starts', path: ['registrationClosesAt'] },
    ) as unknown as z.ZodEffects<T>;
}

export const createTournamentSchema = refineTournament(z.object(tournamentFields));
export type CreateTournamentInput = z.infer<typeof createTournamentSchema>;

// Update: all fields optional; nullable for the ones the organizer can clear.
export const updateTournamentSchema = refineTournament(
  z
    .object({
      ...tournamentFields,
      description: descriptionSchema.nullable(),
      registrationOpensAt: z.coerce.date().nullable(),
      registrationClosesAt: z.coerce.date().nullable(),
      minAge: ageSchema.nullable(),
      maxAge: ageSchema.nullable(),
      maxTeams: z.coerce.number().int().min(2).max(1_000).nullable(),
      location: locationSchema.nullable(),
    })
    .partial(),
);
export type UpdateTournamentInput = z.infer<typeof updateTournamentSchema>;

export const transitionTournamentSchema = z.object({
  action: z.enum(TOURNAMENT_TRANSITIONS),
});
export type TransitionTournamentInput = z.infer<typeof transitionTournamentSchema>;

export const listTournamentsQuerySchema = z.object({
  status: z.enum(TOURNAMENT_STATUSES).optional(),
  format: z.enum(TOURNAMENT_FORMATS).optional(),
  organizerId: z.string().uuid().optional(),
  q: z.string().trim().max(160).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListTournamentsQuery = z.infer<typeof listTournamentsQuerySchema>;
