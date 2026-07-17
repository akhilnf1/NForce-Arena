import type {
  CreateTournamentInput,
  ListTournamentsQuery,
  PaginatedTournaments,
  PublicTournament,
  TournamentTransition,
  UpdateTournamentInput,
} from '@nforce/shared';
import { apiFetch } from '../../lib/apiClient';

/** Build a `/tournaments?…` query string from the (partial) list filters. */
function toQueryString(query: Partial<ListTournamentsQuery> = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

export const tournamentsApi = {
  list: (query: Partial<ListTournamentsQuery> = {}) =>
    apiFetch<PaginatedTournaments>(`/tournaments${toQueryString(query)}`),

  get: (id: string) => apiFetch<{ tournament: PublicTournament }>(`/tournaments/${id}`),

  listMine: (query: Partial<ListTournamentsQuery> = {}) =>
    apiFetch<PaginatedTournaments>(`/tournaments/mine${toQueryString(query)}`),

  getMine: (id: string) => apiFetch<{ tournament: PublicTournament }>(`/tournaments/mine/${id}`),

  create: (input: CreateTournamentInput) =>
    apiFetch<{ tournament: PublicTournament }>('/tournaments', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  update: (id: string, input: UpdateTournamentInput) =>
    apiFetch<{ tournament: PublicTournament }>(`/tournaments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  remove: (id: string) =>
    apiFetch<{ ok: true }>(`/tournaments/${id}`, { method: 'DELETE' }),

  transition: (id: string, action: TournamentTransition) =>
    apiFetch<{ tournament: PublicTournament }>(`/tournaments/${id}/transition`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),
};
