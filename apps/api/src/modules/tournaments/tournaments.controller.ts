import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  createTournamentSchema,
  listTournamentsQuerySchema,
  transitionTournamentSchema,
  updateTournamentSchema,
} from '@nforce/shared';
import { TournamentRepository } from './tournaments.repository.js';
import { TournamentService, type RequestContext } from './tournaments.service.js';

/** Wires the clean-architecture layers together from the Fastify instance. */
function buildService(app: FastifyInstance): TournamentService {
  const repo = new TournamentRepository(app.prisma);
  return new TournamentService({ repo, prisma: app.prisma, log: app.log });
}

function ctxOf(req: FastifyRequest): RequestContext {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] };
}

const idOf = (req: FastifyRequest): string => (req.params as { id: string }).id;

// --- public (no auth) ---

export async function list(req: FastifyRequest, reply: FastifyReply) {
  const query = listTournamentsQuerySchema.parse(req.query);
  const result = await buildService(req.server).list(query);
  reply.send(result);
}

export async function getPublic(req: FastifyRequest, reply: FastifyReply) {
  const tournament = await buildService(req.server).getPublic(idOf(req));
  reply.send({ tournament });
}

// --- organizer / admin ---

export async function create(req: FastifyRequest, reply: FastifyReply) {
  const input = createTournamentSchema.parse(req.body);
  const tournament = await buildService(req.server).create(req.authUser!, input, ctxOf(req));
  reply.code(201).send({ tournament });
}

export async function update(req: FastifyRequest, reply: FastifyReply) {
  const input = updateTournamentSchema.parse(req.body);
  const tournament = await buildService(req.server).update(req.authUser!, idOf(req), input, ctxOf(req));
  reply.send({ tournament });
}

export async function remove(req: FastifyRequest, reply: FastifyReply) {
  await buildService(req.server).delete(req.authUser!, idOf(req), ctxOf(req));
  reply.send({ ok: true });
}

export async function transition(req: FastifyRequest, reply: FastifyReply) {
  const { action } = transitionTournamentSchema.parse(req.body);
  const tournament = await buildService(req.server).transition(req.authUser!, idOf(req), action, ctxOf(req));
  reply.send({ tournament });
}

export async function getOwn(req: FastifyRequest, reply: FastifyReply) {
  const tournament = await buildService(req.server).getOwn(req.authUser!, idOf(req));
  reply.send({ tournament });
}

export async function listMine(req: FastifyRequest, reply: FastifyReply) {
  const query = listTournamentsQuerySchema.parse(req.query);
  const result = await buildService(req.server).listMine(req.authUser!, query);
  reply.send(result);
}
