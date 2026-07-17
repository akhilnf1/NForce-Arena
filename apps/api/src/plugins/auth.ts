import fp from 'fastify-plugin';
import fastifyJwt from '@fastify/jwt';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { RoleName } from '@nforce/shared';
import { loadConfig } from '../lib/config.js';
import { ForbiddenError, UnauthorizedError } from '../lib/errors.js';

/** Shape of the signed JWT payload. */
export interface AuthUser {
  sub: string; // user id
  email: string;
  roles: RoleName[];
}

declare module 'fastify' {
  interface FastifyInstance {
    /** Verifies the bearer token; throws 401 if missing/invalid. */
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    /** Guard factory: requires the user to hold at least one of the roles. */
    requireRole: (
      ...roles: RoleName[]
    ) => (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
  interface FastifyRequest {
    authUser?: AuthUser;
  }
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: AuthUser;
    user: AuthUser;
  }
}

export default fp(async function authPlugin(app: FastifyInstance) {
  const config = loadConfig();

  await app.register(fastifyJwt, {
    secret: config.JWT_SECRET,
    sign: { expiresIn: config.JWT_ACCESS_TTL },
  });

  app.decorate('authenticate', async function (req: FastifyRequest) {
    try {
      const payload = await req.jwtVerify<AuthUser>();
      req.authUser = payload;
    } catch {
      throw new UnauthorizedError('Missing or invalid authentication token');
    }
  });

  app.decorate('requireRole', function (...roles: RoleName[]) {
    return async function (req: FastifyRequest, reply: FastifyReply) {
      // Ensure the request is authenticated first.
      if (!req.authUser) {
        await app.authenticate(req, reply);
      }
      const held = req.authUser?.roles ?? [];
      if (!roles.some((r) => held.includes(r))) {
        throw new ForbiddenError(`Requires one of role(s): ${roles.join(', ')}`);
      }
    };
  });
});
