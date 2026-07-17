import type { FastifyInstance } from 'fastify';
import * as controller from './fixtures.controller.js';

/**
 * Fixture routes. Registered under the `/fixtures` prefix in app.ts.
 * Organizers (of the tournament) or admins schedule/reschedule/transition/delete;
 * fixtures are public information, so detail and per-tournament browse are open.
 * Static routes (`/mine`, `/tournament/:tournamentId`) are declared before `/:id`
 * so a single-segment id never captures them.
 */
export default async function fixtureRoutes(app: FastifyInstance) {
  const organizer = { preHandler: app.requireRole('ORGANIZER', 'PLATFORM_ADMIN') };

  // Organizer management
  app.post('/', organizer, controller.create);
  app.get('/mine', organizer, controller.listMine);
  app.patch('/:id', organizer, controller.update);
  app.post('/:id/transition', organizer, controller.transition);
  app.delete('/:id', organizer, controller.remove);

  // Public browse
  app.get('/tournament/:tournamentId', controller.listForTournament);
  app.get('/:id', controller.getById);
}
