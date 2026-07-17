import type { FastifyInstance } from 'fastify';
import * as controller from './bookings.controller.js';

/**
 * Booking routes. Registered under the `/bookings` prefix in app.ts.
 * Organizers request slots and cancel their own; ground owners (of the ground)
 * or admins review and confirm/reject. Validation uses the shared Zod DTOs.
 * Static routes (`/mine`, `/incoming`) are declared before `/:id` so they are
 * not captured as an id.
 */
export default async function bookingRoutes(app: FastifyInstance) {
  const organizer = { preHandler: app.requireRole('ORGANIZER', 'PLATFORM_ADMIN') };
  const owner = { preHandler: app.requireRole('GROUND_OWNER', 'PLATFORM_ADMIN') };
  const authed = { preHandler: app.authenticate };

  // Requester self-service
  app.post('/', organizer, controller.create);
  app.get('/mine', organizer, controller.listMine);
  app.post('/:id/cancel', authed, controller.cancel);

  // Ground-owner review
  app.get('/incoming', owner, controller.listIncoming);
  app.post('/:id/confirm', owner, controller.confirm);
  app.post('/:id/reject', owner, controller.reject);

  // Shared detail (authorization enforced in the service)
  app.get('/:id', authed, controller.getById);
}
