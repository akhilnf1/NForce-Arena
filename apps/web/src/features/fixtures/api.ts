import type {
  CreateFixtureInput,
  FixtureTransition,
  ListFixturesQuery,
  PaginatedFixtures,
  PublicFixture,
  UpdateFixtureInput,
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

export const fixturesApi = {
  listForTournament: (tournamentId: string, query: Partial<ListFixturesQuery> = {}) =>
    apiFetch<PaginatedFixtures>(`/fixtures/tournament/${tournamentId}${toQueryString(query)}`),

  listMine: (query: Partial<ListFixturesQuery> = {}) =>
    apiFetch<PaginatedFixtures>(`/fixtures/mine${toQueryString(query)}`),

  get: (id: string) => apiFetch<{ fixture: PublicFixture }>(`/fixtures/${id}`),

  create: (input: CreateFixtureInput) =>
    apiFetch<{ fixture: PublicFixture }>('/fixtures', { method: 'POST', body: JSON.stringify(input) }),

  update: (id: string, input: UpdateFixtureInput) =>
    apiFetch<{ fixture: PublicFixture }>(`/fixtures/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),

  transition: (id: string, action: FixtureTransition) =>
    apiFetch<{ fixture: PublicFixture }>(`/fixtures/${id}/transition`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),

  remove: (id: string) => apiFetch<void>(`/fixtures/${id}`, { method: 'DELETE' }),
};
