import type { FastifyInstance } from 'fastify';
import * as controller from './auth.controller.js';

/**
 * Auth + current-user routes. Registered under the `/auth` prefix in app.ts.
 * Validation is performed with the shared Zod DTOs inside each controller.
 */
export default async function authRoutes(app: FastifyInstance) {
  // Public
  app.post('/register', controller.register);
  app.post('/login', controller.login);
  app.post('/verify-email', controller.verifyEmail);
  app.post('/resend-verification', controller.resendVerification);
  app.post('/request-password-reset', controller.requestPasswordReset);
  app.post('/reset-password', controller.resetPassword);

  // Authenticated (current user)
  app.get('/me', { preHandler: app.authenticate }, controller.me);
  app.patch('/me', { preHandler: app.authenticate }, controller.updateProfile);
}
