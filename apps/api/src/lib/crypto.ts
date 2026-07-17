import { randomBytes, createHash } from 'node:crypto';
import argon2 from 'argon2';

/** High-entropy opaque token for email verification / password reset. */
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Deterministic hash used to store/look up tokens. SHA-256 (not Argon2) because
 * the token is already high-entropy and we must query by equality.
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password);
}

export function verifyPassword(hash: string, password: string): Promise<boolean> {
  return argon2.verify(hash, password);
}
