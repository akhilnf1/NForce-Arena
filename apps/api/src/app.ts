import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { loadConfig } from './lib/config.js';
import { registerErrorHandler } from './middleware/errorHandler.js';
import prismaPlugin from './plugins/prisma.js';
import authPlugin from './plugins/auth.js';
import adaptersPlugin from './adapters/index.js';
import healthRoutes from './modules/health/health.routes.js';
import authRoutes from './modules/auth/auth.routes.js';
import tournamentRoutes from './modules/tournaments/tournaments.routes.js';
import registrationRoutes from './modules/registrations/registrations.routes.js';
import teamRoutes from './modules/teams/teams.routes.js';
import groundRoutes from './modules/grounds/grounds.routes.js';
import bookingRoutes from './modules/bookings/bookings.routes.js';
import fixtureRoutes from './modules/fixtures/fixtures.routes.js';
import umpireRoutes from './modules/umpires/umpires.routes.js';
import resultRoutes from './modules/results/results.routes.js';
import notificationRoutes from './modules/notifications/notifications.routes.js';

/**
 * Builds and configures the Fastify instance. Kept separate from `server.ts`
 * so tests can spin up the app without binding a port.
 */
export async function buildApp(): Promise<FastifyInstance> {
  const config = loadConfig();

  const app = Fastify({
    logger: {
      level: config.NODE_ENV === 'production' ? 'info' : 'debug',
      transport:
        config.NODE_ENV === 'development'
          ? { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } }
          : undefined,
    },
  });

  // --- security & infra plugins ---
  await app.register(helmet);
  await app.register(cors, { origin: config.WEB_ORIGIN, credentials: true });
  await app.register(rateLimit, {
    max: config.RATE_LIMIT_MAX,
    timeWindow: config.RATE_LIMIT_WINDOW,
  });

  // --- app plugins ---
  await app.register(prismaPlugin);
  await app.register(authPlugin);
  await app.register(adaptersPlugin);

  registerErrorHandler(app);

  // --- routes (feature modules registered under /api) ---
  await app.register(
    async (api) => {
      await api.register(healthRoutes);
      await api.register(authRoutes, { prefix: '/auth' });
      await api.register(tournamentRoutes, { prefix: '/tournaments' });
      await api.register(registrationRoutes, { prefix: '/registrations' });
      await api.register(teamRoutes, { prefix: '/teams' });
      await api.register(groundRoutes, { prefix: '/grounds' });
      await api.register(bookingRoutes, { prefix: '/bookings' });
      await api.register(fixtureRoutes, { prefix: '/fixtures' });
      await api.register(umpireRoutes, { prefix: '/umpires' });
      await api.register(resultRoutes, { prefix: '/results' });
      await api.register(notificationRoutes, { prefix: '/notifications' });
    },
    { prefix: '/api' },
  );

  return app;
}
