import type { FastifyInstance } from 'fastify';
import * as controller from './tournaments.controller.js';

/**
 * Tournament routes. Registered under the `/tournaments` prefix in app.ts.
 * Public browse endpoints are unauthenticated; all writes and owner views are
 * gated to ORGANIZER / PLATFORM_ADMIN. Validation uses the shared Zod DTOs.
 */
export default async function tournamentRoutes(app: FastifyInstance) {
  const organizer = { preHandler: app.requireRole('ORGANIZER', 'PLATFORM_ADMIN') };

  // Owner/admin views (declared before `/:id` so `/mine` isn't captured as an id).
  app.get('/mine', organizer, controller.listMine);
  app.get('/mine/:id', organizer, controller.getOwn);

  // Public browse
  app.get('/', controller.list);
  app.get('/:id', controller.getPublic);

  // Organizer / admin writes
  app.post('/', organizer, controller.create);
  app.patch('/:id', organizer, controller.update);
  app.delete('/:id', organizer, controller.remove);
  app.post('/:id/transition', organizer, controller.transition);
}
