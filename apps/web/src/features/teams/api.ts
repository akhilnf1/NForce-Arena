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
import { apiFetch } from '../../lib/apiClient';

function toQueryString(query: Record<string, unknown> = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

export interface PaginatedRoster {
  items: PublicRosterEntry[];
  page: number;
  pageSize: number;
  total: number;
}

export const teamsApi = {
  create: (input: CreateTeamInput) =>
    apiFetch<{ team: PublicTeam }>('/teams', { method: 'POST', body: JSON.stringify(input) }),

  update: (id: string, input: UpdateTeamInput) =>
    apiFetch<{ team: PublicTeam }>(`/teams/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),

  remove: (id: string) => apiFetch<void>(`/teams/${id}`, { method: 'DELETE' }),

  getById: (id: string) => apiFetch<{ team: PublicTeam }>(`/teams/${id}`),

  listMine: (query: Partial<ListTeamsQuery> = {}) =>
    apiFetch<PaginatedTeams>(`/teams/mine${toQueryString(query)}`),

  invite: (teamId: string, input: InviteToRosterInput) =>
    apiFetch<{ rosterEntry: PublicRosterEntry }>(`/teams/${teamId}/roster`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  removeRoster: (teamId: string, rosterId: string) =>
    apiFetch<{ rosterEntry: PublicRosterEntry }>(`/teams/${teamId}/roster/${rosterId}/remove`, {
      method: 'POST',
    }),

  listMyRoster: (query: Partial<ListRosterQuery> = {}) =>
    apiFetch<PaginatedRoster>(`/teams/roster/mine${toQueryString(query)}`),

  accept: (rosterId: string) =>
    apiFetch<{ rosterEntry: PublicRosterEntry }>(`/teams/roster/${rosterId}/accept`, { method: 'POST' }),

  decline: (rosterId: string) =>
    apiFetch<{ rosterEntry: PublicRosterEntry }>(`/teams/roster/${rosterId}/decline`, { method: 'POST' }),
};
