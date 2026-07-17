import type { FastifyInstance } from 'fastify';
import * as controller from './teams.controller.js';

/**
 * Team & roster routes. Registered under the `/teams` prefix in app.ts.
 * Managers (TEAM_MANAGER) or admins create/manage teams and their rosters;
 * invited players respond to and view their own invitations. Validation uses
 * the shared Zod DTOs. Static player-centric routes are declared before the
 * `/:id` params so find-my-way resolves them unambiguously.
 */
export default async function teamRoutes(app: FastifyInstance) {
  const manager = { preHandler: app.requireRole('TEAM_MANAGER', 'PLATFORM_ADMIN') };
  const authed = { preHandler: app.authenticate };

  // Player self-service (roster invitations)
  app.get('/roster/mine', authed, controller.listMyRoster);
  app.post('/roster/:rosterId/accept', authed, controller.acceptInvite);
  app.post('/roster/:rosterId/decline', authed, controller.declineInvite);

  // Manager: team CRUD
  app.post('/', manager, controller.create);
  app.get('/mine', manager, controller.listMine);
  app.get('/:id', authed, controller.getOne);
  app.patch('/:id', manager, controller.update);
  app.delete('/:id', manager, controller.remove);

  // Manager: roster management
  app.post('/:id/roster', manager, controller.invite);
  app.post('/:id/roster/:rosterId/remove', manager, controller.removeRoster);
}
