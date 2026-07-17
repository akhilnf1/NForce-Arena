import { z } from 'zod';
import { RESULT_OUTCOMES } from '../types/enums.js';

const runsSchema = z.coerce.number().int().min(0).max(2000);
const wicketsSchema = z.coerce.number().int().min(0).max(10);
// Decimal(4,1): overs are stored to one decimal place (e.g. 19.3 = 19 overs, 3 balls).
const oversSchema = z.coerce.number().min(0).max(999.9);

/**
 * Enter (or update — the endpoint is an upsert) the team-level result for a
 * fixture. A `WIN` requires a `winnerTeamId` (validated against the fixture's
 * teams in the service); every other outcome must omit it. Innings figures are
 * optional; when both sides supply runs + overs, standings NRR is computed.
 */
export const enterResultSchema = z
  .object({
    outcome: z.enum(RESULT_OUTCOMES),
    winnerTeamId: z.string().uuid().nullish(),
    homeRuns: runsSchema.nullish(),
    homeWickets: wicketsSchema.nullish(),
    homeOvers: oversSchema.nullish(),
    awayRuns: runsSchema.nullish(),
    awayWickets: wicketsSchema.nullish(),
    awayOvers: oversSchema.nullish(),
    manOfMatch: z.string().trim().min(1).max(160).nullish(),
    summary: z.string().trim().max(2000).nullish(),
  })
  .refine((v) => v.outcome !== 'WIN' || !!v.winnerTeamId, {
    message: 'a WIN needs a winnerTeamId',
    path: ['winnerTeamId'],
  })
  .refine((v) => v.outcome === 'WIN' || v.winnerTeamId == null, {
    message: 'winnerTeamId is only valid for a WIN outcome',
    path: ['winnerTeamId'],
  });
export type EnterResultInput = z.infer<typeof enterResultSchema>;
