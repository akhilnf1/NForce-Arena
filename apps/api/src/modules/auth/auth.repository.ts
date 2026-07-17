import type { PrismaClient, Prisma } from '@prisma/client';
import type { RoleName } from '@nforce/shared';

/** User with its roles eagerly loaded — the standard shape services operate on. */
export type UserWithRoles = Prisma.UserGetPayload<{
  include: { roles: { include: { role: true } } };
}>;

const withRoles = { roles: { include: { role: true } } } as const;

export type AuthTokenType = 'EMAIL_VERIFICATION' | 'PASSWORD_RESET';

/** Data-access layer for auth/users. No business rules live here. */
export class AuthRepository {
  constructor(private readonly prisma: PrismaClient) {}

  findByEmail(email: string): Promise<UserWithRoles | null> {
    return this.prisma.user.findUnique({ where: { email }, include: withRoles });
  }

  findById(id: string): Promise<UserWithRoles | null> {
    return this.prisma.user.findUnique({ where: { id }, include: withRoles });
  }

  async createUser(
    data: {
      email: string;
      passwordHash: string;
      firstName: string;
      lastName: string;
      phone?: string;
      dateOfBirth?: Date;
    },
    roleNames: RoleName[],
  ): Promise<UserWithRoles> {
    const roles = await this.prisma.role.findMany({ where: { name: { in: roleNames } } });
    return this.prisma.user.create({
      data: {
        ...data,
        roles: { create: roles.map((r) => ({ roleId: r.id })) },
      },
      include: withRoles,
    });
  }

  updateProfile(
    id: string,
    data: Prisma.UserUpdateInput,
  ): Promise<UserWithRoles> {
    return this.prisma.user.update({ where: { id }, data, include: withRoles });
  }

  updatePassword(id: string, passwordHash: string): Promise<void> {
    return this.prisma.user.update({ where: { id }, data: { passwordHash } }).then(() => undefined);
  }

  markEmailVerified(id: string): Promise<void> {
    return this.prisma.user
      .update({ where: { id }, data: { emailVerified: true, emailVerifiedAt: new Date() } })
      .then(() => undefined);
  }

  // --- one-time tokens (email verification / password reset) ---

  createToken(userId: string, type: AuthTokenType, tokenHash: string, expiresAt: Date) {
    return this.prisma.authToken.create({ data: { userId, type, tokenHash, expiresAt } });
  }

  async findValidToken(tokenHash: string, type: AuthTokenType) {
    const token = await this.prisma.authToken.findUnique({ where: { tokenHash } });
    if (!token || token.type !== type || token.usedAt || token.expiresAt < new Date()) {
      return null;
    }
    return token;
  }

  markTokenUsed(id: string): Promise<void> {
    return this.prisma.authToken.update({ where: { id }, data: { usedAt: new Date() } }).then(() => undefined);
  }

  /** Invalidate any outstanding tokens of a type for a user (e.g. before issuing a new one). */
  invalidateTokens(userId: string, type: AuthTokenType): Promise<Prisma.BatchPayload> {
    return this.prisma.authToken.updateMany({
      where: { userId, type, usedAt: null },
      data: { usedAt: new Date() },
    });
  }
}
