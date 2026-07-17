import type { PublicUser, RoleName } from '@nforce/shared';
import type { UserWithRoles } from './auth.repository.js';

/** Strip sensitive fields and flatten roles into the API-safe shape. */
export function toPublicUser(user: UserWithRoles): PublicUser {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
    dateOfBirth: user.dateOfBirth ? user.dateOfBirth.toISOString() : null,
    emailVerified: user.emailVerified,
    roles: user.roles.map((r) => r.role.name as RoleName),
    createdAt: user.createdAt.toISOString(),
  };
}
