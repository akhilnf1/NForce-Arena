import { z } from 'zod';
import { NOTIFICATION_STATUSES } from '../types/enums.js';

/** Filter/paginate the caller's own notification feed. */
export const listNotificationsQuerySchema = z.object({
  status: z.enum(NOTIFICATION_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>;
