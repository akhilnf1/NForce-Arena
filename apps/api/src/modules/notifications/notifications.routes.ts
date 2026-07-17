import type { FastifyInstance } from 'fastify';
import * as controller from './notifications.controller.js';

/**
 * Notification feed routes. Registered under the `/notifications` prefix in app.ts.
 * Every route is auth-guarded and self-scoped in the service (a user only ever
 * sees/mutates their own notifications). Static routes are declared before `/:id/*`.
 */
export default async function notificationRoutes(app: FastifyInstance) {
  const authed = { preHandler: app.authenticate };

  app.get('/', authed, controller.list);
  app.get('/unread-count', authed, controller.unreadCount);
  app.post('/read-all', authed, controller.markAllRead);
  app.post('/:id/read', authed, controller.markRead);
}
