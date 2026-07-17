import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createGroundSchema, listGroundsQuerySchema, updateGroundSchema } from '@nforce/shared';
import { GroundRepository } from './grounds.repository.js';
import { GroundService, type RequestContext } from './grounds.service.js';

/** Wires the clean-architecture layers together from the Fastify instance. */
function buildService(app: FastifyInstance): GroundService {
  const repo = new GroundRepository(app.prisma);
  return new GroundService({ repo, prisma: app.prisma, log: app.log });
}

function ctxOf(req: FastifyRequest): RequestContext {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] };
}

const idOf = (req: FastifyRequest): string => (req.params as { id: string }).id;

// --- public (no auth) ---

export async function list(req: FastifyRequest, reply: FastifyReply) {
  const query = listGroundsQuerySchema.parse(req.query);
  const result = await buildService(req.server).list(query);
  reply.send(result);
}

export async function getPublic(req: FastifyRequest, reply: FastifyReply) {
  const ground = await buildService(req.server).getPublic(idOf(req));
  reply.send({ ground });
}

// --- ground owner / admin ---

export async function create(req: FastifyRequest, reply: FastifyReply) {
  const input = createGroundSchema.parse(req.body);
  const ground = await buildService(req.server).create(req.authUser!, input, ctxOf(req));
  reply.code(201).send({ ground });
}

export async function update(req: FastifyRequest, reply: FastifyReply) {
  const input = updateGroundSchema.parse(req.body);
  const ground = await buildService(req.server).update(req.authUser!, idOf(req), input, ctxOf(req));
  reply.send({ ground });
}

export async function remove(req: FastifyRequest, reply: FastifyReply) {
  await buildService(req.server).delete(req.authUser!, idOf(req), ctxOf(req));
  reply.code(204).send();
}

export async function getOwn(req: FastifyRequest, reply: FastifyReply) {
  const ground = await buildService(req.server).getOwn(req.authUser!, idOf(req));
  reply.send({ ground });
}

export async function listMine(req: FastifyRequest, reply: FastifyReply) {
  const query = listGroundsQuerySchema.parse(req.query);
  const result = await buildService(req.server).listMine(req.authUser!, query);
  reply.send(result);
}
