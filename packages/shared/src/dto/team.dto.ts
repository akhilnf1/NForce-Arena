import { z } from 'zod';
import { ROSTER_STATUSES } from '../types/enums.js';

// Reusable field schemas ------------------------------------------------------

const teamNameSchema = z.string().trim().min(1).max(120);
const jerseySchema = z.coerce.number().int().min(0).max(999);

/** A TEAM_MANAGER creates a team (optionally already linked to a tournament). */
export const createTeamSchema = z.object({
  name: teamNameSchema,
  tournamentId: z.string().uuid().optional(),
});
export type CreateTeamInput = z.infer<typeof createTeamSchema>;

/** Update: name and/or the tournament link (which may be cleared with null). */
export const updateTeamSchema = z
  .object({
    name: teamNameSchema,
    tournamentId: z.string().uuid().nullable(),
  })
  .partial();
export type UpdateTeamInput = z.infer<typeof updateTeamSchema>;

export const listTeamsQuerySchema = z.object({
  tournamentId: z.string().uuid().optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListTeamsQuery = z.infer<typeof listTeamsQuerySchema>;

/** A manager invites a player onto the roster. */
export const inviteToRosterSchema = z.object({
  playerId: z.string().uuid(),
  jerseyNumber: jerseySchema.optional(),
});
export type InviteToRosterInput = z.infer<typeof inviteToRosterSchema>;

export const listRosterQuerySchema = z.object({
  status: z.enum(ROSTER_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListRosterQuery = z.infer<typeof listRosterQuerySchema>;
