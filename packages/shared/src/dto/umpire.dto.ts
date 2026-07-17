import { z } from 'zod';
import { ASSIGNMENT_STATUSES, UMPIRE_ROLES } from '../types/enums.js';

/**
 * An umpire applies to officiate a fixture in a given role slot → APPLIED.
 * The organizer then accepts (→ ACCEPTED) or declines (→ DECLINED).
 */
export const applyToFixtureSchema = z.object({
  fixtureId: z.string().uuid(),
  role: z.enum(UMPIRE_ROLES).default('MAIN'),
});
export type ApplyToFixtureInput = z.infer<typeof applyToFixtureSchema>;

/**
 * An organizer assigns a specific umpire to a fixture role slot. Organizer
 * placements are confirmed immediately → ACCEPTED (the umpire may withdraw).
 */
export const assignUmpireSchema = z.object({
  fixtureId: z.string().uuid(),
  umpireId: z.string().uuid(),
  role: z.enum(UMPIRE_ROLES).default('MAIN'),
});
export type AssignUmpireInput = z.infer<typeof assignUmpireSchema>;

export const listAssignmentsQuerySchema = z.object({
  fixtureId: z.string().uuid().optional(),
  status: z.enum(ASSIGNMENT_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListAssignmentsQuery = z.infer<typeof listAssignmentsQuerySchema>;
