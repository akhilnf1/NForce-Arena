import type { FastifyBaseLogger } from 'fastify';
import type { Prisma, PrismaClient } from '@prisma/client';
import type {
  CreateTeamInput,
  InviteToRosterInput,
  ListRosterQuery,
  ListTeamsQuery,
  PaginatedTeams,
  PublicRosterEntry,
  PublicTeam,
  UpdateTeamInput,
} from '@nforce/shared';
import { ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors.js';
import { writeAudit } from '../audit/audit.service.js';
import type { AuthUser } from '../../plugins/auth.js';
import type { TournamentService } from '../tournaments/tournaments.service.js';
import type { AuthService } from '../auth/auth.service.js';
import type { NotificationService } from '../notifications/notifications.service.js';
import type { RosterEntryWithRefs, TeamRepository, TeamWithDetails } from './teams.repository.js';
import { toPublicRosterEntry, toPublicTeam } from './teams.mapper.js';

/** Request context threaded into services for auditing. */
export interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

export interface TeamServiceDeps {
  repo: TeamRepository;
  prisma: PrismaClient;
  log: FastifyBaseLogger;
  tournaments: TournamentService;
  users: AuthService;
  notifications: NotificationService;
  /** Injected clock so tests can control invite/join timestamps. */
  now?: () => Date;
}

export class TeamService {
  private readonly now: () => Date;
  constructor(private readonly deps: TeamServiceDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  /** A team manager creates a team, optionally linked to a tournament. */
  async create(actor: AuthUser, input: CreateTeamInput, ctx: RequestContext): Promise<PublicTeam> {
    if (input.tournamentId) await this.deps.tournaments.getById(input.tournamentId); // 404 if missing

    const created = await this.deps.repo.create({
      name: input.name,
      managerId: actor.sub,
      tournamentId: input.tournamentId ?? null,
    });

    await this.audit(actor, 'team.created', created.id, ctx);
    return toPublicTeam(created);
  }

  async update(actor: AuthUser, id: string, input: UpdateTeamInput, ctx: RequestContext): Promise<PublicTeam> {
    const team = await this.requireTeam(id);
    this.assertCanManage(actor, team);

    if (input.tournamentId) await this.deps.tournaments.getById(input.tournamentId); // 404 if missing

    const data: Prisma.TeamUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.tournamentId !== undefined) {
      data.tournament = input.tournamentId
        ? { connect: { id: input.tournamentId } }
        : { disconnect: true };
    }

    const updated = await this.deps.repo.update(id, data);
    await this.audit(actor, 'team.updated', id, ctx);
    return toPublicTeam(updated);
  }

  async delete(actor: AuthUser, id: string, ctx: RequestContext): Promise<void> {
    const team = await this.requireTeam(id);
    this.assertCanManage(actor, team);
    await this.deps.repo.delete(id); // roster cascades; registration/fixture links are set null
    await this.audit(actor, 'team.deleted', id, ctx);
  }

  /**
   * Internal cross-module getter (no visibility checks) used by other services
   * (e.g. fixtures) that need the full team regardless of the caller's role.
   */
  async getInternal(id: string): Promise<PublicTeam> {
    return toPublicTeam(await this.requireTeam(id));
  }

  /** Team detail — visible to the manager, admins, or a player on its roster. */
  async getById(actor: AuthUser, id: string): Promise<PublicTeam> {
    const team = await this.requireTeam(id);
    const isMember = team.roster.some((r) => r.playerId === actor.sub);
    if (!isMember) this.assertCanManage(actor, team);
    return toPublicTeam(team);
  }

  /** Teams the caller manages. */
  async listMine(actor: AuthUser, query: ListTeamsQuery): Promise<PaginatedTeams> {
    const where: Prisma.TeamWhereInput = {
      managerId: actor.sub,
      ...(query.tournamentId ? { tournamentId: query.tournamentId } : {}),
      ...(query.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await this.deps.repo.list({
      where,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });
    return { items: rows.map(toPublicTeam), page: query.page, pageSize: query.pageSize, total };
  }

  // --- roster ---

  /** The manager invites a player onto the roster (or re-invites one who left). */
  async invite(
    actor: AuthUser,
    teamId: string,
    input: InviteToRosterInput,
    ctx: RequestContext,
  ): Promise<PublicRosterEntry> {
    const team = await this.requireTeam(teamId);
    this.assertCanManage(actor, team);

    const player = await this.deps.users.me(input.playerId); // 404 if the user doesn't exist

    const existing = await this.deps.repo.findRosterEntry(teamId, input.playerId);
    if (existing && (existing.status === 'INVITED' || existing.status === 'ACTIVE')) {
      throw new ConflictError('This player is already on the roster');
    }

    // Re-invite an entry that was previously DECLINED/REMOVED, else create fresh.
    // The @@unique([teamId, playerId]) index is the DB backstop → 409.
    const entry = existing
      ? await this.deps.repo.updateRosterEntry(existing.id, {
          status: 'INVITED',
          jerseyNumber: input.jerseyNumber ?? null,
          invitedAt: this.now(),
          joinedAt: null,
        })
      : await this.deps.repo.createRosterEntry({
          teamId,
          playerId: input.playerId,
          jerseyNumber: input.jerseyNumber ?? null,
          status: 'INVITED',
        });

    await this.audit(actor, 'roster.invited', entry.id, ctx);
    await this.deps.notifications.notify({
      userId: player.id,
      type: 'roster.invited',
      title: 'Team invitation',
      body: `You've been invited to join "${team.name}".`,
      relatedType: 'TeamRoster',
      relatedId: entry.id,
      email: {
        to: player.email,
        html: `<p>You've been invited to join <strong>${team.name}</strong>. Open NForce Arena to accept.</p>`,
        text: `You've been invited to join ${team.name}. Open NForce Arena to accept.`,
      },
    });

    return toPublicRosterEntry(entry);
  }

  /** The invited player accepts, joining the team. */
  async accept(actor: AuthUser, rosterId: string, ctx: RequestContext): Promise<PublicRosterEntry> {
    const entry = await this.requireRoster(rosterId);
    this.assertIsInvitedPlayer(actor, entry);
    if (entry.status !== 'INVITED') throw new ConflictError('This invitation can no longer be accepted');

    const updated = await this.deps.repo.updateRosterEntry(rosterId, {
      status: 'ACTIVE',
      joinedAt: this.now(),
    });
    await this.audit(actor, 'roster.accepted', rosterId, ctx);
    await this.notifyManager(entry, 'accepted');
    return toPublicRosterEntry(updated);
  }

  /** The invited player declines. */
  async decline(actor: AuthUser, rosterId: string, ctx: RequestContext): Promise<PublicRosterEntry> {
    const entry = await this.requireRoster(rosterId);
    this.assertIsInvitedPlayer(actor, entry);
    if (entry.status !== 'INVITED') throw new ConflictError('This invitation can no longer be declined');

    const updated = await this.deps.repo.updateRosterEntry(rosterId, { status: 'DECLINED' });
    await this.audit(actor, 'roster.declined', rosterId, ctx);
    await this.notifyManager(entry, 'declined');
    return toPublicRosterEntry(updated);
  }

  /** The manager removes a player from the roster (soft — the row is kept as REMOVED). */
  async remove(actor: AuthUser, rosterId: string, ctx: RequestContext): Promise<PublicRosterEntry> {
    const entry = await this.requireRoster(rosterId);
    const team = await this.requireTeam(entry.teamId);
    this.assertCanManage(actor, team);
    if (entry.status !== 'INVITED' && entry.status !== 'ACTIVE') {
      throw new ConflictError('This roster entry cannot be removed');
    }

    const updated = await this.deps.repo.updateRosterEntry(rosterId, { status: 'REMOVED' });
    await this.audit(actor, 'roster.removed', rosterId, ctx);
    await this.deps.notifications.notify({
      userId: entry.playerId,
      type: 'roster.removed',
      title: 'Removed from team',
      body: `You've been removed from "${team.name}".`,
      relatedType: 'TeamRoster',
      relatedId: rosterId,
    });
    return toPublicRosterEntry(updated);
  }

  /** The caller's own roster entries (invitations and memberships) across teams. */
  async listMyRoster(actor: AuthUser, query: ListRosterQuery): Promise<{
    items: PublicRosterEntry[];
    page: number;
    pageSize: number;
    total: number;
  }> {
    const where = { playerId: actor.sub, ...(query.status ? { status: query.status } : {}) };
    const [rows, total] = await this.deps.repo.listRoster({
      where,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    });
    return { items: rows.map(toPublicRosterEntry), page: query.page, pageSize: query.pageSize, total };
  }

  // --- internals ---

  private async requireTeam(id: string): Promise<TeamWithDetails> {
    const team = await this.deps.repo.findById(id);
    if (!team) throw new NotFoundError('Team not found');
    return team;
  }

  private async requireRoster(id: string): Promise<RosterEntryWithRefs> {
    const entry = await this.deps.repo.findRosterById(id);
    if (!entry) throw new NotFoundError('Roster entry not found');
    return entry;
  }

  private assertCanManage(actor: AuthUser, team: TeamWithDetails): void {
    const isManager = team.managerId === actor.sub;
    const isAdmin = actor.roles.includes('PLATFORM_ADMIN');
    if (!isManager && !isAdmin) throw new ForbiddenError('You do not manage this team');
  }

  private assertIsInvitedPlayer(actor: AuthUser, entry: RosterEntryWithRefs): void {
    if (entry.playerId !== actor.sub) {
      throw new ForbiddenError('You can only respond to your own invitation');
    }
  }

  private async notifyManager(entry: RosterEntryWithRefs, outcome: 'accepted' | 'declined'): Promise<void> {
    const team = await this.deps.repo.findById(entry.teamId);
    if (!team) return; // team vanished; nothing to notify
    const who = `${entry.player.firstName} ${entry.player.lastName}`;
    await this.deps.notifications.notify({
      userId: team.managerId,
      type: `roster.${outcome}`,
      title: outcome === 'accepted' ? 'Invitation accepted' : 'Invitation declined',
      body: `${who} ${outcome} the invitation to "${team.name}".`,
      relatedType: 'TeamRoster',
      relatedId: entry.id,
    });
  }

  private audit(actor: AuthUser, action: string, entityId: string, ctx: RequestContext): Promise<void> {
    const entityType = action.startsWith('roster.') ? 'TeamRoster' : 'Team';
    return writeAudit(this.deps.prisma, {
      actorUserId: actor.sub,
      action,
      entityType,
      entityId,
      ...ctx,
    });
  }
}
