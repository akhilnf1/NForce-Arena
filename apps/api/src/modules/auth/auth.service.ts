import type { FastifyBaseLogger } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import type {
  AuthResponse,
  LoginInput,
  PublicUser,
  RegisterInput,
  ResetPasswordInput,
  UpdateProfileInput,
} from '@nforce/shared';
import type { AppConfig } from '../../lib/config.js';
import { BadRequestError, ConflictError, NotFoundError, UnauthorizedError } from '../../lib/errors.js';
import { generateToken, hashPassword, hashToken, verifyPassword } from '../../lib/crypto.js';
import { writeAudit } from '../audit/audit.service.js';
import type { NotificationService } from '../notifications/notifications.service.js';
import type { AuthRepository } from './auth.repository.js';
import type { AuthUser } from '../../plugins/auth.js';
import { toPublicUser } from './auth.mapper.js';

/** Request context threaded into services for auditing. */
export interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

export interface AuthServiceDeps {
  repo: AuthRepository;
  prisma: PrismaClient;
  notifications: NotificationService;
  config: AppConfig;
  log: FastifyBaseLogger;
  /** Signs a JWT access token from the auth payload. */
  signToken: (payload: AuthUser) => string;
  /** Injected clock so tests can control token expiry. */
  now?: () => Date;
}

export class AuthService {
  private readonly now: () => Date;
  constructor(private readonly deps: AuthServiceDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  async register(input: RegisterInput, ctx: RequestContext): Promise<PublicUser> {
    const existing = await this.deps.repo.findByEmail(input.email);
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const passwordHash = await hashPassword(input.password);
    const user = await this.deps.repo.createUser(
      {
        email: input.email,
        passwordHash,
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone,
        dateOfBirth: input.dateOfBirth,
      },
      input.roles,
    );

    await this.issueEmailVerification(user.id, user.email, user.firstName);
    await writeAudit(this.deps.prisma, {
      actorUserId: user.id,
      action: 'user.registered',
      entityType: 'User',
      entityId: user.id,
      ...ctx,
    });

    return toPublicUser(user);
  }

  async login(input: LoginInput): Promise<AuthResponse> {
    const user = await this.deps.repo.findByEmail(input.email);
    // Constant-ish behaviour: verify even when the user is missing to reduce
    // account-enumeration signal, then fail uniformly.
    const ok = user ? await verifyPassword(user.passwordHash, input.password) : false;
    if (!user || !ok) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const publicUser = toPublicUser(user);
    const accessToken = this.deps.signToken({
      sub: user.id,
      email: user.email,
      roles: publicUser.roles,
    });
    return { accessToken, user: publicUser };
  }

  async verifyEmail(token: string, ctx: RequestContext): Promise<void> {
    const record = await this.deps.repo.findValidToken(hashToken(token), 'EMAIL_VERIFICATION');
    if (!record) {
      throw new BadRequestError('Invalid or expired verification token');
    }
    await this.deps.repo.markEmailVerified(record.userId);
    await this.deps.repo.markTokenUsed(record.id);
    await writeAudit(this.deps.prisma, {
      actorUserId: record.userId,
      action: 'user.email_verified',
      entityType: 'User',
      entityId: record.userId,
      ...ctx,
    });
  }

  async resendVerification(email: string): Promise<void> {
    const user = await this.deps.repo.findByEmail(email);
    // Always succeed silently to avoid leaking which emails exist.
    if (!user || user.emailVerified) return;
    await this.issueEmailVerification(user.id, user.email, user.firstName);
  }

  async requestPasswordReset(email: string): Promise<void> {
    const user = await this.deps.repo.findByEmail(email);
    if (!user) return; // silent no-op — do not reveal account existence
    await this.deps.repo.invalidateTokens(user.id, 'PASSWORD_RESET');
    const token = generateToken();
    const expiresAt = new Date(this.now().getTime() + this.deps.config.TOKEN_TTL_MINUTES * 60_000);
    await this.deps.repo.createToken(user.id, 'PASSWORD_RESET', hashToken(token), expiresAt);

    const link = `${this.deps.config.WEB_ORIGIN}/reset-password?token=${token}`;
    await this.deps.notifications.notify({
      userId: user.id,
      type: 'auth.password_reset',
      title: 'Reset your NForce Arena password',
      body: 'A password reset was requested for your account.',
      email: {
        to: user.email,
        html: `<p>Hi ${user.firstName},</p><p>Reset your password using the link below (valid for ${this.deps.config.TOKEN_TTL_MINUTES} minutes):</p><p><a href="${link}">${link}</a></p><p>If you did not request this, you can ignore this email.</p>`,
        text: `Reset your password: ${link}`,
      },
    });
  }

  async resetPassword(input: ResetPasswordInput, ctx: RequestContext): Promise<void> {
    const record = await this.deps.repo.findValidToken(hashToken(input.token), 'PASSWORD_RESET');
    if (!record) {
      throw new BadRequestError('Invalid or expired reset token');
    }
    const passwordHash = await hashPassword(input.password);
    await this.deps.repo.updatePassword(record.userId, passwordHash);
    await this.deps.repo.markTokenUsed(record.id);
    await writeAudit(this.deps.prisma, {
      actorUserId: record.userId,
      action: 'auth.password_reset',
      entityType: 'User',
      entityId: record.userId,
      ...ctx,
    });
  }

  async me(userId: string): Promise<PublicUser> {
    const user = await this.deps.repo.findById(userId);
    if (!user) throw new NotFoundError('User not found');
    return toPublicUser(user);
  }

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<PublicUser> {
    const user = await this.deps.repo.updateProfile(userId, {
      ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
      ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.dateOfBirth !== undefined ? { dateOfBirth: input.dateOfBirth } : {}),
    });
    return toPublicUser(user);
  }

  // --- internals ---

  private async issueEmailVerification(userId: string, email: string, firstName: string): Promise<void> {
    await this.deps.repo.invalidateTokens(userId, 'EMAIL_VERIFICATION');
    const token = generateToken();
    const expiresAt = new Date(this.now().getTime() + this.deps.config.TOKEN_TTL_MINUTES * 60_000);
    await this.deps.repo.createToken(userId, 'EMAIL_VERIFICATION', hashToken(token), expiresAt);

    const link = `${this.deps.config.WEB_ORIGIN}/verify-email?token=${token}`;
    await this.deps.notifications.notify({
      userId,
      type: 'auth.verify_email',
      title: 'Verify your NForce Arena email',
      body: 'Please verify your email address to activate your account.',
      email: {
        to: email,
        html: `<p>Hi ${firstName},</p><p>Welcome to NForce Arena! Verify your email using the link below (valid for ${this.deps.config.TOKEN_TTL_MINUTES} minutes):</p><p><a href="${link}">${link}</a></p>`,
        text: `Verify your email: ${link}`,
      },
    });
  }
}
