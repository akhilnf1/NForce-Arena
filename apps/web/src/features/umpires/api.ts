import type {
  ApplyToFixtureInput,
  AssignUmpireInput,
  ListAssignmentsQuery,
  PaginatedUmpireAssignments,
  PublicUmpireAssignment,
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

export const umpiresApi = {
  listMine: (query: Partial<ListAssignmentsQuery> = {}) =>
    apiFetch<PaginatedUmpireAssignments>(`/umpires/mine${toQueryString(query)}`),

  listForFixture: (fixtureId: string, query: Partial<ListAssignmentsQuery> = {}) =>
    apiFetch<PaginatedUmpireAssignments>(`/umpires/fixture/${fixtureId}${toQueryString(query)}`),

  get: (id: string) => apiFetch<{ assignment: PublicUmpireAssignment }>(`/umpires/${id}`),

  apply: (input: ApplyToFixtureInput) =>
    apiFetch<{ assignment: PublicUmpireAssignment }>('/umpires/apply', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  assign: (input: AssignUmpireInput) =>
    apiFetch<{ assignment: PublicUmpireAssignment }>('/umpires/assign', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  accept: (id: string) =>
    apiFetch<{ assignment: PublicUmpireAssignment }>(`/umpires/${id}/accept`, { method: 'POST' }),

  decline: (id: string) =>
    apiFetch<{ assignment: PublicUmpireAssignment }>(`/umpires/${id}/decline`, { method: 'POST' }),

  withdraw: (id: string) =>
    apiFetch<{ assignment: PublicUmpireAssignment }>(`/umpires/${id}/withdraw`, { method: 'POST' }),
};
