import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { AppError, ConflictError, PG_EXCLUSION_VIOLATION, PG_UNIQUE_VIOLATION, pgCode } from '../lib/errors.js';

/** Consistent error envelope returned to clients. */
interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((err: FastifyError | Error, req: FastifyRequest, reply: FastifyReply) => {
    // 1. Known domain errors.
    if (err instanceof AppError) {
      reply.code(err.statusCode).send(body(err.code, err.message, err.details));
      return;
    }

    // 2. Zod validation errors (from manual .parse in services).
    if (err instanceof ZodError) {
      reply.code(400).send(body('VALIDATION_ERROR', 'Validation failed', err.flatten()));
      return;
    }

    // 3. Postgres constraint violations from the three critical constraints.
    const code = pgCode(err);
    if (code === PG_EXCLUSION_VIOLATION || code === PG_UNIQUE_VIOLATION) {
      const conflict = new ConflictError('Resource conflicts with an existing record');
      reply.code(conflict.statusCode).send(body(conflict.code, conflict.message));
      return;
    }

    // 4. Fastify's own validation (schema) errors.
    const withStatus = err as FastifyError;
    if (withStatus.statusCode && withStatus.statusCode < 500) {
      reply.code(withStatus.statusCode).send(body(withStatus.code ?? 'BAD_REQUEST', err.message));
      return;
    }

    // 5. Anything else: log and return a generic 500.
    req.log.error({ err }, 'Unhandled error');
    reply.code(500).send(body('INTERNAL_ERROR', 'Something went wrong'));
  });

  app.setNotFoundHandler((req: FastifyRequest, reply: FastifyReply) => {
    reply.code(404).send(body('NOT_FOUND', `Route ${req.method} ${req.url} not found`));
  });
}

function body(code: string, message: string, details?: unknown): ErrorBody {
  return { error: { code, message, ...(details !== undefined ? { details } : {}) } };
}
