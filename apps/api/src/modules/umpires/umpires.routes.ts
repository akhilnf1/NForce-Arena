import type { FastifyInstance } from 'fastify';
import * as controller from './umpires.controller.js';

/**
 * Umpire-assignment routes. Registered under the `/umpires` prefix in app.ts.
 * Umpires apply to / withdraw from fixtures; organizers (of the fixture's
 * tournament) or admins assign, accept, decline, and review the queue. Validation
 * uses the shared Zod DTOs. Static routes (`/apply`, `/assign`, `/mine`,
 * `/fixture/:fixtureId`) are declared before `/:id` so an id never captures them.
 */
export default async function umpireRoutes(app: FastifyInstance) {
  const umpire = { preHandler: app.requireRole('UMPIRE', 'PLATFORM_ADMIN') };
  const organizer = { preHandler: app.requireRole('ORGANIZER', 'PLATFORM_ADMIN') };
  const authed = { preHandler: app.authenticate };

  // Umpire self-service
  app.post('/apply', umpire, controller.apply);
  app.get('/mine', umpire, controller.listMine);
  app.post('/:id/withdraw', authed, controller.withdraw);

  // Organizer assignment & review
  app.post('/assign', organizer, controller.assign);
  app.get('/fixture/:fixtureId', organizer, controller.listForFixture);
  app.post('/:id/accept', organizer, controller.accept);
  app.post('/:id/decline', organizer, controller.decline);

  // Shared detail (authorization enforced in the service)
  app.get('/:id', authed, controller.getById);
}
