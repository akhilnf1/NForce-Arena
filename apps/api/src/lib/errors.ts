/**
 * Domain errors used across the service layer. The global error handler
 * (src/middleware/errorHandler.ts) maps these to HTTP responses.
 */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', details?: unknown) {
    super(400, 'BAD_REQUEST', message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden') {
    super(403, 'FORBIDDEN', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Not found') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Conflict', details?: unknown) {
    super(409, 'CONFLICT', message, details);
  }
}

/**
 * PostgreSQL error codes for the three critical constraints. Repository/service
 * code catches Prisma errors carrying these and rethrows a ConflictError.
 */
export const PG_EXCLUSION_VIOLATION = '23P01';
export const PG_UNIQUE_VIOLATION = '23505';

/** Extract the underlying Postgres SQLSTATE code from a Prisma error, if any. */
export function pgCode(err: unknown): string | undefined {
  if (err && typeof err === 'object') {
    // Prisma wraps the driver code under `meta.code` / `code` depending on path.
    const meta = (err as { meta?: { code?: string } }).meta;
    if (meta?.code) return meta.code;
    const code = (err as { code?: string }).code;
    // Prisma known-request errors use P-codes; the raw driver uses SQLSTATE.
    if (code && /^\d/.test(code)) return code;
  }
  return undefined;
}
