import type { FastifyInstance } from 'fastify';
import * as controller from './registrations.controller.js';

/**
 * Registration routes. Registered under the `/registrations` prefix in app.ts.
 * Players register/withdraw their own; organizers (of the tournament) or admins
 * review and approve/reject. Validation uses the shared Zod DTOs.
 */
export default async function registrationRoutes(app: FastifyInstance) {
  const organizer = { preHandler: app.requireRole('ORGANIZER', 'PLATFORM_ADMIN') };
  const player = { preHandler: app.requireRole('PLAYER', 'PLATFORM_ADMIN') };
  const authed = { preHandler: app.authenticate };

  // Player self-service
  app.post('/', player, controller.create);
  app.get('/mine', authed, controller.listMine);
  app.post('/:id/withdraw', authed, controller.withdraw);

  // Organizer review
  app.get('/tournament/:tournamentId', organizer, controller.listForTournament);
  app.post('/:id/approve', organizer, controller.approve);
  app.post('/:id/reject', organizer, controller.reject);
}
