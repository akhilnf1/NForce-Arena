import type { FastifyInstance } from 'fastify';
import * as controller from './results.controller.js';

/**
 * Result + standings routes. Registered under the `/results` prefix in app.ts.
 * The organizer (of the fixture's tournament) or an admin enters/updates a
 * fixture result (an upsert via PUT); results and standings are public reads.
 */
export default async function resultRoutes(app: FastifyInstance) {
  const organizer = { preHandler: app.requireRole('ORGANIZER', 'PLATFORM_ADMIN') };

  // Organizer result entry (create-or-update)
  app.put('/fixture/:fixtureId', organizer, controller.enterResult);

  // Public reads
  app.get('/fixture/:fixtureId', controller.getForFixture);
  app.get('/tournament/:tournamentId/standings', controller.getStandings);
}
