import { z } from 'zod';
import { REGISTRATION_STATUSES } from '../types/enums.js';

/** A player registers for a tournament (individually, or linked to a team). */
export const createRegistrationSchema = z.object({
  tournamentId: z.string().uuid(),
  teamId: z.string().uuid().optional(),
});
export type CreateRegistrationInput = z.infer<typeof createRegistrationSchema>;

export const listRegistrationsQuerySchema = z.object({
  status: z.enum(REGISTRATION_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListRegistrationsQuery = z.infer<typeof listRegistrationsQuerySchema>;
