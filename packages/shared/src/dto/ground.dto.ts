import { z } from 'zod';
import { GROUND_STATUSES } from '../types/enums.js';

// Reusable field schemas ------------------------------------------------------

const nameSchema = z.string().trim().min(1).max(160);
const addressSchema = z.string().trim().max(300);
const pitchTypeSchema = z.string().trim().max(80);
const capacitySchema = z.coerce.number().int().min(0).max(1_000_000);

/** A GROUND_OWNER registers a ground (defaults to ACTIVE). */
export const createGroundSchema = z.object({
  name: nameSchema,
  address: addressSchema.optional(),
  capacity: capacitySchema.optional(),
  pitchType: pitchTypeSchema.optional(),
});
export type CreateGroundInput = z.infer<typeof createGroundSchema>;

/** Update: all fields optional; nullable for the ones the owner can clear. */
export const updateGroundSchema = z
  .object({
    name: nameSchema,
    address: addressSchema.nullable(),
    capacity: capacitySchema.nullable(),
    pitchType: pitchTypeSchema.nullable(),
    status: z.enum(GROUND_STATUSES),
  })
  .partial();
export type UpdateGroundInput = z.infer<typeof updateGroundSchema>;

export const listGroundsQuerySchema = z.object({
  status: z.enum(GROUND_STATUSES).optional(),
  q: z.string().trim().max(160).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListGroundsQuery = z.infer<typeof listGroundsQuerySchema>;
