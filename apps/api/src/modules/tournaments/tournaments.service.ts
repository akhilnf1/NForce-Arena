import type { FastifyBaseLogger } from 'fastify';
import type { Prisma, PrismaClient } from '@prisma/client';
import type {
  CreateTournamentInput,
  ListTournamentsQuery,
  PaginatedTournaments,
  PublicTournament,
  TournamentStatus,
  TournamentTransition,
  UpdateTournamentInput,
} from '@nforce/shared';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors.js';
import { writeAudit } from '../audit/audit.service.js';
import type { AuthUser } from '../../plugins/auth.js';
import type { TournamentEntity, TournamentRepository } from './tournaments.repository.js';
import { toPublicTournament } from './tournaments.mapper.js';

/** Request context threaded into services for auditing. */
export interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

export interface TournamentServiceDeps {
  repo: TournamentRepository;
  prisma: PrismaClient;
  log: FastifyBaseLogger;
}

/** Allowed target statuses from each status — the guarded state machine. */
const TRANSITIONS: Record<TournamentStatus, TournamentStatus[]> = {
  DRAFT: ['PUBLISHED', 'CANCELLED'],
  PUBLISHED: ['REGISTRATION_OPEN', 'CANCELLED'],
  REGISTRATION_OPEN: ['REGISTRATION_CLOSED', 'CANCELLED'],
  REGISTRATION_CLOSED: ['IN_PROGRESS', 'REGISTRATION_OPEN', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

/** Organizer action → the status it transitions the tournament into. */
const ACTION_TARGET: Record<TournamentTransition, TournamentStatus> = {
  publish: 'PUBLISHED',
  openRegistration: 'REGISTRATION_OPEN',
  closeRegistration: 'REGISTRATION_CLOSED',
  start: 'IN_PROGRESS',
  complete: 'COMPLETED',
  cancel: 'CANCELLED',
};

/** Fields an organizer may still edit after a tournament has left DRAFT. */
const SAFE_AFTER_PUBLISH = new Set<keyof UpdateTournamentInput>([
  'description',
  'location',
  'pointsWin',
  'pointsTie',
  'pointsNoResult',
  'pointsLoss',
]);

export class TournamentService {
  constructor(private readonly deps: TournamentServiceDeps) {}

  async create(actor: AuthUser, input: CreateTournamentInput, ctx: RequestContext): Promise<PublicTournament> {
    const created = await this.deps.repo.create({
      name: input.name,
      description: input.description,
      organizerId: actor.sub,
      format: input.format,
      status: 'DRAFT',
      startDate: input.startDate,
      endDate: input.endDate,
      registrationOpensAt: input.registrationOpensAt,
      registrationClosesAt: input.registrationClosesAt,
      minAge: input.minAge,
      maxAge: input.maxAge,
      maxTeams: input.maxTeams,
      location: input.location,
      pointsWin: input.pointsWin,
      pointsTie: input.pointsTie,
      pointsNoResult: input.pointsNoResult,
      pointsLoss: input.pointsLoss,
    });

    await writeAudit(this.deps.prisma, {
      actorUserId: actor.sub,
      action: 'tournament.created',
      entityType: 'Tournament',
      entityId: created.id,
      ...ctx,
    });

    return toPublicTournament(created);
  }

  async update(
    actor: AuthUser,
    id: string,
    input: UpdateTournamentInput,
    ctx: RequestContext,
  ): Promise<PublicTournament> {
    const existing = await this.requireTournament(id);
    this.assertCanManage(actor, existing);

    // Once out of DRAFT, only a safe subset of fields may change.
    if (existing.status !== 'DRAFT') {
      const attempted = Object.keys(input) as (keyof UpdateTournamentInput)[];
      const locked = attempted.filter((k) => input[k] !== undefined && !SAFE_AFTER_PUBLISH.has(k));
      if (locked.length > 0) {
        throw new BadRequestError(
          `Cannot edit these fields once a tournament is published: ${locked.join(', ')}`,
        );
      }
    }

    const data: Prisma.TournamentUpdateInput = {};
    for (const key of Object.keys(input) as (keyof UpdateTournamentInput)[]) {
      if (input[key] !== undefined) {
        // Nullable fields carry null through to clear them; Prisma accepts it.
        (data as Record<string, unknown>)[key] = input[key];
      }
    }

    const updated = await this.deps.repo.update(id, data);

    await writeAudit(this.deps.prisma, {
      actorUserId: actor.sub,
      action: 'tournament.updated',
      entityType: 'Tournament',
      entityId: id,
      changes: { before: snapshot(existing), after: snapshot(updated) } as Prisma.InputJsonValue,
      ...ctx,
    });

    return toPublicTournament(updated);
  }

  async delete(actor: AuthUser, id: string, ctx: RequestContext): Promise<void> {
    const existing = await this.requireTournament(id);
    this.assertCanManage(actor, existing);
    if (existing.status !== 'DRAFT') {
      throw new ConflictError('Only draft tournaments can be deleted; cancel it instead');
    }
    await this.deps.repo.delete(id);
    await writeAudit(this.deps.prisma, {
      actorUserId: actor.sub,
      action: 'tournament.deleted',
      entityType: 'Tournament',
      entityId: id,
      ...ctx,
    });
  }

  async transition(
    actor: AuthUser,
    id: string,
    action: TournamentTransition,
    ctx: RequestContext,
  ): Promise<PublicTournament> {
    const existing = await this.requireTournament(id);
    this.assertCanManage(actor, existing);

    const from = existing.status as TournamentStatus;
    const target = ACTION_TARGET[action];
    if (!TRANSITIONS[from].includes(target)) {
      throw new ConflictError(`Cannot ${action} a tournament in status ${from}`);
    }

    const updated = await this.deps.repo.update(id, { status: target });
    await writeAudit(this.deps.prisma, {
      actorUserId: actor.sub,
      action: `tournament.${action}`,
      entityType: 'Tournament',
      entityId: id,
      changes: { before: from, after: target } as Prisma.InputJsonValue,
      ...ctx,
    });
    return toPublicTournament(updated);
  }

  /**
   * Internal cross-module getter (no DRAFT filtering) used by other services
   * (e.g. registrations) that need the full tournament regardless of visibility.
   */
  async getById(id: string): Promise<PublicTournament> {
    return toPublicTournament(await this.requireTournament(id));
  }

  /** Public detail: drafts are hidden from everyone but the owner/admin path. */
  async getPublic(id: string): Promise<PublicTournament> {
    const t = await this.deps.repo.findById(id);
    if (!t || t.status === 'DRAFT') throw new NotFoundError('Tournament not found');
    return toPublicTournament(t);
  }

  /** Owner/admin detail: can see their own drafts too. */
  async getOwn(actor: AuthUser, id: string): Promise<PublicTournament> {
    const t = await this.requireTournament(id);
    this.assertCanManage(actor, t);
    return toPublicTournament(t);
  }

  /** The caller's own tournaments across all statuses (including drafts). */
  async listMine(actor: AuthUser, query: ListTournamentsQuery): Promise<PaginatedTournaments> {
    const where: Prisma.TournamentWhereInput = {
      organizerId: actor.sub,
      ...(query.status ? { status: query.status } : {}),
      ...(query.format ? { format: query.format } : {}),
      ...(query.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
    };

    const [rows, total] = await this.deps.repo.list({
      where,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });

    return {
      items: rows.map(toPublicTournament),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  /** Public browse — always excludes DRAFT tournaments. */
  async list(query: ListTournamentsQuery): Promise<PaginatedTournaments> {
    // An explicit DRAFT filter can never match on the public path.
    if (query.status === 'DRAFT') {
      return { items: [], page: query.page, pageSize: query.pageSize, total: 0 };
    }

    const where: Prisma.TournamentWhereInput = {
      status: query.status ?? { not: 'DRAFT' },
      ...(query.format ? { format: query.format } : {}),
      ...(query.organizerId ? { organizerId: query.organizerId } : {}),
      ...(query.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
    };

    const [rows, total] = await this.deps.repo.list({
      where,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });

    return {
      items: rows.map(toPublicTournament),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  // --- internals ---

  private async requireTournament(id: string): Promise<TournamentEntity> {
    const t = await this.deps.repo.findById(id);
    if (!t) throw new NotFoundError('Tournament not found');
    return t;
  }

  private assertCanManage(actor: AuthUser, tournament: TournamentEntity): void {
    const isOwner = tournament.organizerId === actor.sub;
    const isAdmin = actor.roles.includes('PLATFORM_ADMIN');
    if (!isOwner && !isAdmin) {
      throw new ForbiddenError('You do not have permission to manage this tournament');
    }
  }
}

/** Compact field snapshot stored in the audit `changes` diff. */
function snapshot(t: TournamentEntity): Record<string, unknown> {
  return {
    name: t.name,
    description: t.description,
    format: t.format,
    status: t.status,
    startDate: t.startDate.toISOString(),
    endDate: t.endDate.toISOString(),
    location: t.location,
    maxTeams: t.maxTeams,
    minAge: t.minAge,
    maxAge: t.maxAge,
    pointsWin: t.pointsWin,
    pointsTie: t.pointsTie,
    pointsNoResult: t.pointsNoResult,
    pointsLoss: t.pointsLoss,
  };
}
