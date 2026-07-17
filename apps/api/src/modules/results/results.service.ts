import type { FastifyBaseLogger } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import type {
  EnterResultInput,
  PublicResult,
  PublicStanding,
  PublicTournament,
  TournamentStandings,
} from '@nforce/shared';
import { BadRequestError, ConflictError, ForbiddenError } from '../../lib/errors.js';
import { writeAudit } from '../audit/audit.service.js';
import type { AuthUser } from '../../plugins/auth.js';
import type { FixtureService } from '../fixtures/fixtures.service.js';
import type { TournamentService } from '../tournaments/tournaments.service.js';
import type { TeamService } from '../teams/teams.service.js';
import type { NotificationService } from '../notifications/notifications.service.js';
import type { ResultRepository, StandingRow } from './results.repository.js';
import { toPublicResult, toPublicStanding } from './results.mapper.js';

/** Request context threaded into services for auditing. */
export interface RequestContext {
  ipAddress?: string;
  userAgent?: string;
}

export interface ResultServiceDeps {
  repo: ResultRepository;
  prisma: PrismaClient;
  log: FastifyBaseLogger;
  fixtures: FixtureService;
  tournaments: TournamentService;
  teams: TeamService;
  notifications: NotificationService;
}

/** Mutable per-team tally used while recomputing standings. */
interface Tally {
  teamId: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  noResult: number;
  points: number;
  runsFor: number;
  oversFor: number;
  runsAgainst: number;
  oversAgainst: number;
  hasRunRate: boolean;
}

export class ResultService {
  constructor(private readonly deps: ResultServiceDeps) {}

  /**
   * Enter (or update) the team-level result for a fixture, mark the fixture
   * COMPLETED, and recompute the tournament's standings. Idempotent — the
   * endpoint is an upsert and standings are recomputed from scratch each time.
   */
  async enterResult(
    actor: AuthUser,
    fixtureId: string,
    input: EnterResultInput,
    ctx: RequestContext,
  ): Promise<PublicResult> {
    const fixture = await this.deps.fixtures.getPublic(fixtureId); // 404 if missing
    const tournament = await this.deps.tournaments.getById(fixture.tournamentId);
    this.assertOwns(actor, tournament);

    // Entering a result completes the fixture (bypassing the state machine), so
    // guard the one status that must never be resurrected: a cancelled match.
    if (fixture.status === 'CANCELLED') {
      throw new ConflictError('Cannot enter a result for a cancelled fixture');
    }
    if (!fixture.homeTeamId || !fixture.awayTeamId) {
      throw new BadRequestError('Both teams must be set on the fixture before entering a result');
    }
    if (input.outcome === 'WIN') {
      if (input.winnerTeamId !== fixture.homeTeamId && input.winnerTeamId !== fixture.awayTeamId) {
        throw new BadRequestError('winnerTeamId must be the fixture home or away team');
      }
    }

    const result = await this.deps.repo.upsert(fixtureId, {
      outcome: input.outcome,
      winnerTeamId: input.outcome === 'WIN' ? (input.winnerTeamId ?? null) : null,
      homeRuns: input.homeRuns ?? null,
      homeWickets: input.homeWickets ?? null,
      homeOvers: input.homeOvers ?? null,
      awayRuns: input.awayRuns ?? null,
      awayWickets: input.awayWickets ?? null,
      awayOvers: input.awayOvers ?? null,
      manOfMatch: input.manOfMatch ?? null,
      summary: input.summary ?? null,
      enteredById: actor.sub,
    });

    // A played match is completed; recompute the table (constraint #4).
    await this.deps.fixtures.markCompleted(fixtureId);
    await this.recomputeStandings(tournament);

    await writeAudit(this.deps.prisma, {
      actorUserId: actor.sub,
      action: 'result.entered',
      entityType: 'Result',
      entityId: result.id,
      ...ctx,
    });
    await this.notifyTeamManagers(fixture.homeTeamId, fixture.awayTeamId, tournament.name, result.id);

    return toPublicResult(result);
  }

  /** The result for a fixture (public), or null when none has been entered. */
  async getForFixture(fixtureId: string): Promise<PublicResult | null> {
    const r = await this.deps.repo.findByFixture(fixtureId);
    return r ? toPublicResult(r) : null;
  }

  /** Public standings table for a (non-draft) tournament. */
  async getStandings(tournamentId: string): Promise<TournamentStandings> {
    await this.deps.tournaments.getPublic(tournamentId); // 404 if missing/draft
    const rows = await this.deps.repo.listStandings(tournamentId);
    return { tournamentId, items: rows.map(toPublicStanding) };
  }

  // --- standings recompute ---

  /**
   * Recompute every standings row for a tournament from its results, applying the
   * tournament's configurable points (W/T/NR/L). NRR is a simplified net run rate
   * (runs-for/overs-for − runs-against/overs-against), left null when a team has no
   * innings figures. Rows are ranked by points, then NRR.
   */
  private async recomputeStandings(tournament: PublicTournament): Promise<PublicStanding[]> {
    const results = await this.deps.repo.findForTournament(tournament.id);
    const tallies = new Map<string, Tally>();

    const tallyFor = (teamId: string): Tally => {
      let t = tallies.get(teamId);
      if (!t) {
        t = {
          teamId,
          played: 0,
          won: 0,
          lost: 0,
          tied: 0,
          noResult: 0,
          points: 0,
          runsFor: 0,
          oversFor: 0,
          runsAgainst: 0,
          oversAgainst: 0,
          hasRunRate: false,
        };
        tallies.set(teamId, t);
      }
      return t;
    };

    for (const r of results) {
      const home = r.fixture.homeTeamId;
      const away = r.fixture.awayTeamId;
      if (!home || !away) continue; // a result on an incomplete pairing can't score

      const h = tallyFor(home);
      const a = tallyFor(away);
      h.played += 1;
      a.played += 1;

      switch (r.outcome) {
        case 'WIN': {
          const winner = r.winnerTeamId === home ? h : r.winnerTeamId === away ? a : null;
          const loser = winner === h ? a : winner === a ? h : null;
          if (winner && loser) {
            winner.won += 1;
            winner.points += tournament.pointsWin;
            loser.lost += 1;
            loser.points += tournament.pointsLoss;
          }
          break;
        }
        case 'TIE':
        case 'DRAW':
          h.tied += 1;
          a.tied += 1;
          h.points += tournament.pointsTie;
          a.points += tournament.pointsTie;
          break;
        case 'NO_RESULT':
        case 'ABANDONED':
          h.noResult += 1;
          a.noResult += 1;
          h.points += tournament.pointsNoResult;
          a.points += tournament.pointsNoResult;
          break;
      }

      // NRR accumulation — only when both innings are fully recorded.
      if (r.homeRuns != null && r.homeOvers != null && r.awayRuns != null && r.awayOvers != null) {
        const homeOvers = oversToDecimal(Number(r.homeOvers));
        const awayOvers = oversToDecimal(Number(r.awayOvers));
        if (homeOvers > 0 && awayOvers > 0) {
          h.runsFor += r.homeRuns;
          h.oversFor += homeOvers;
          h.runsAgainst += r.awayRuns;
          h.oversAgainst += awayOvers;
          h.hasRunRate = true;
          a.runsFor += r.awayRuns;
          a.oversFor += awayOvers;
          a.runsAgainst += r.homeRuns;
          a.oversAgainst += homeOvers;
          a.hasRunRate = true;
        }
      }
    }

    const rows: StandingRow[] = [...tallies.values()].map((t) => ({
      teamId: t.teamId,
      played: t.played,
      won: t.won,
      lost: t.lost,
      tied: t.tied,
      noResult: t.noResult,
      points: t.points,
      netRunRate:
        t.hasRunRate && t.oversFor > 0 && t.oversAgainst > 0
          ? round3(t.runsFor / t.oversFor - t.runsAgainst / t.oversAgainst)
          : null,
      rank: null,
    }));

    // Rank by points, then NRR (a missing NRR sorts last).
    rows.sort((x, y) => y.points - x.points || (y.netRunRate ?? -Infinity) - (x.netRunRate ?? -Infinity));
    rows.forEach((row, i) => {
      row.rank = i + 1;
    });

    await this.deps.repo.replaceStandings(tournament.id, rows);
    return rows.map((r) => ({ ...r, id: '', tournamentId: tournament.id, team: { id: r.teamId, name: '' } }));
  }

  // --- internals ---

  private assertOwns(actor: AuthUser, tournament: PublicTournament): void {
    const isOwner = tournament.organizerId === actor.sub;
    const isAdmin = actor.roles.includes('PLATFORM_ADMIN');
    if (!isOwner && !isAdmin) {
      throw new ForbiddenError('You do not manage this tournament');
    }
  }

  private async notifyTeamManagers(
    homeTeamId: string,
    awayTeamId: string,
    tournamentName: string,
    resultId: string,
  ): Promise<void> {
    const managerIds = new Set<string>();
    for (const teamId of [homeTeamId, awayTeamId]) {
      const team = await this.deps.teams.getInternal(teamId).catch(() => null);
      if (team) managerIds.add(team.managerId);
    }
    await Promise.all(
      [...managerIds].map((userId) =>
        this.deps.notifications.notify({
          userId,
          type: 'result.entered',
          title: 'Result posted',
          body: `A result was posted for your match in "${tournamentName}".`,
          relatedType: 'Result',
          relatedId: resultId,
        }),
      ),
    );
  }
}

/** Convert cricket overs (e.g. 19.3 = 19 overs + 3 balls) to a true decimal (19.5). */
function oversToDecimal(overs: number): number {
  const whole = Math.floor(overs);
  const balls = Math.round((overs - whole) * 10);
  return whole + balls / 6;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
