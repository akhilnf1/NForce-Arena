import type { FastifyBaseLogger } from 'fastify';
import type { Prisma, PrismaClient } from '@prisma/client';
import type {
  CreateGroundInput,
  ListGroundsQuery,
  PaginatedGrounds,
  PublicGround,
  UpdateGroundInput,
} from '@nforce/shared';
import { ForbiddenError, NotFoundError } from '../../lib/errors.js';
import { writeAudit } from '../audit/audit.service.js';
import type { AuthUser } from '../../plugins/auth.js';
import type { GroundRepository, GroundWithOwner } from './grounds.repository.js';
import { toPublicGround } from './grounds.mapper.js';

/** Request context threaded into services for auditing. */
export interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

export interface GroundServiceDeps {
  repo: GroundRepository;
  prisma: PrismaClient;
  log: FastifyBaseLogger;
}

export class GroundService {
  constructor(private readonly deps: GroundServiceDeps) {}

  /** A ground owner registers a ground (defaults to ACTIVE). */
  async create(actor: AuthUser, input: CreateGroundInput, ctx: RequestContext): Promise<PublicGround> {
    const created = await this.deps.repo.create({
      ownerId: actor.sub,
      name: input.name,
      address: input.address ?? null,
      capacity: input.capacity ?? null,
      pitchType: input.pitchType ?? null,
      status: 'ACTIVE',
    });

    await this.audit(actor, 'ground.created', created.id, ctx);
    return toPublicGround(created);
  }

  async update(actor: AuthUser, id: string, input: UpdateGroundInput, ctx: RequestContext): Promise<PublicGround> {
    const existing = await this.requireGround(id);
    this.assertCanManage(actor, existing);

    const data: Prisma.GroundUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.address !== undefined) data.address = input.address;
    if (input.capacity !== undefined) data.capacity = input.capacity;
    if (input.pitchType !== undefined) data.pitchType = input.pitchType;
    if (input.status !== undefined) data.status = input.status;

    const updated = await this.deps.repo.update(id, data);
    await this.audit(actor, 'ground.updated', id, ctx);
    return toPublicGround(updated);
  }

  async delete(actor: AuthUser, id: string, ctx: RequestContext): Promise<void> {
    const existing = await this.requireGround(id);
    this.assertCanManage(actor, existing);
    // Bookings reference grounds (Phase 6); a ground with bookings raises a
    // Postgres FK violation, which the error handler maps to 409.
    await this.deps.repo.delete(id);
    await this.audit(actor, 'ground.deleted', id, ctx);
  }

  /**
   * Internal cross-module getter (no status filtering) used by other services
   * (e.g. bookings) that need the full ground regardless of visibility.
   */
  async getById(id: string): Promise<PublicGround> {
    return toPublicGround(await this.requireGround(id));
  }

  /** Public detail: only ACTIVE grounds are visible. */
  async getPublic(id: string): Promise<PublicGround> {
    const g = await this.deps.repo.findById(id);
    if (!g || g.status !== 'ACTIVE') throw new NotFoundError('Ground not found');
    return toPublicGround(g);
  }

  /** Owner/admin detail: can see their own INACTIVE grounds too. */
  async getOwn(actor: AuthUser, id: string): Promise<PublicGround> {
    const g = await this.requireGround(id);
    this.assertCanManage(actor, g);
    return toPublicGround(g);
  }

  /** The caller's own grounds across all statuses. */
  async listMine(actor: AuthUser, query: ListGroundsQuery): Promise<PaginatedGrounds> {
    const where: Prisma.GroundWhereInput = {
      ownerId: actor.sub,
      ...(query.status ? { status: query.status } : {}),
      ...(query.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await this.deps.repo.list({
      where,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });
    return { items: rows.map(toPublicGround), page: query.page, pageSize: query.pageSize, total };
  }

  /** Public browse — always restricted to ACTIVE grounds. */
  async list(query: ListGroundsQuery): Promise<PaginatedGrounds> {
    const where: Prisma.GroundWhereInput = {
      status: 'ACTIVE',
      ...(query.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await this.deps.repo.list({
      where,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });
    return { items: rows.map(toPublicGround), page: query.page, pageSize: query.pageSize, total };
  }

  // --- internals ---

  private async requireGround(id: string): Promise<GroundWithOwner> {
    const g = await this.deps.repo.findById(id);
    if (!g) throw new NotFoundError('Ground not found');
    return g;
  }

  private assertCanManage(actor: AuthUser, ground: GroundWithOwner): void {
    const isOwner = ground.ownerId === actor.sub;
    const isAdmin = actor.roles.includes('PLATFORM_ADMIN');
    if (!isOwner && !isAdmin) throw new ForbiddenError('You do not have permission to manage this ground');
  }

  private audit(actor: AuthUser, action: string, entityId: string, ctx: RequestContext): Promise<void> {
    return writeAudit(this.deps.prisma, {
      actorUserId: actor.sub,
      action,
      entityType: 'Ground',
      entityId,
      ...ctx,
    });
  }
}
