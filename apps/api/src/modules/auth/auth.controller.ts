import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  loginSchema,
  registerSchema,
  requestPasswordResetSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from '@nforce/shared';
import { loadConfig } from '../../lib/config.js';
import { NotificationService } from '../notifications/notifications.service.js';
import { AuthRepository } from './auth.repository.js';
import { AuthService, type RequestContext } from './auth.service.js';

/** Wires the clean-architecture layers together from the Fastify instance. */
function buildService(app: FastifyInstance): AuthService {
  const repo = new AuthRepository(app.prisma);
  const notifications = new NotificationService(app.prisma, app.email, app.log);
  return new AuthService({
    repo,
    prisma: app.prisma,
    notifications,
    config: loadConfig(),
    log: app.log,
    signToken: (payload) => app.jwt.sign(payload),
  });
}

function ctxOf(req: FastifyRequest): RequestContext {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] };
}

export async function register(req: FastifyRequest, reply: FastifyReply) {
  const input = registerSchema.parse(req.body);
  const user = await buildService(req.server).register(input, ctxOf(req));
  reply.code(201).send({ user });
}

export async function login(req: FastifyRequest, reply: FastifyReply) {
  const input = loginSchema.parse(req.body);
  const result = await buildService(req.server).login(input);
  reply.send(result);
}

export async function verifyEmail(req: FastifyRequest, reply: FastifyReply) {
  const input = verifyEmailSchema.parse(req.body);
  await buildService(req.server).verifyEmail(input.token, ctxOf(req));
  reply.send({ ok: true });
}

export async function resendVerification(req: FastifyRequest, reply: FastifyReply) {
  const input = requestPasswordResetSchema.parse(req.body); // same shape: { email }
  await buildService(req.server).resendVerification(input.email);
  // Always 200 — never reveal whether the email exists / is already verified.
  reply.send({ ok: true });
}

export async function requestPasswordReset(req: FastifyRequest, reply: FastifyReply) {
  const input = requestPasswordResetSchema.parse(req.body);
  await buildService(req.server).requestPasswordReset(input.email);
  // Always 200 — never reveal whether the email exists.
  reply.send({ ok: true });
}

export async function resetPassword(req: FastifyRequest, reply: FastifyReply) {
  const input = resetPasswordSchema.parse(req.body);
  await buildService(req.server).resetPassword(input, ctxOf(req));
  reply.send({ ok: true });
}

export async function me(req: FastifyRequest, reply: FastifyReply) {
  const user = await buildService(req.server).me(req.authUser!.sub);
  reply.send({ user });
}

export async function updateProfile(req: FastifyRequest, reply: FastifyReply) {
  const input = updateProfileSchema.parse(req.body);
  const user = await buildService(req.server).updateProfile(req.authUser!.sub, input);
  reply.send({ user });
}
