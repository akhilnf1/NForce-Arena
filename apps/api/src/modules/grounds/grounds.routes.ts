import type { FastifyInstance } from 'fastify';
import * as controller from './grounds.controller.js';

/**
 * Ground routes. Registered under the `/grounds` prefix in app.ts.
 * Public browse endpoints are unauthenticated (ACTIVE grounds only); all writes
 * and owner views are gated to GROUND_OWNER / PLATFORM_ADMIN. Validation uses the
 * shared Zod DTOs. Owner views are declared before `/:id` so `/mine` isn't
 * captured as an id.
 */
export default async function groundRoutes(app: FastifyInstance) {
  const owner = { preHandler: app.requireRole('GROUND_OWNER', 'PLATFORM_ADMIN') };

  // Owner/admin views (declared before `/:id`).
  app.get('/mine', owner, controller.listMine);
  app.get('/mine/:id', owner, controller.getOwn);

  // Public browse
  app.get('/', controller.list);
  app.get('/:id', controller.getPublic);

  // Ground owner / admin writes
  app.post('/', owner, controller.create);
  app.patch('/:id', owner, controller.update);
  app.delete('/:id', owner, controller.remove);
}
