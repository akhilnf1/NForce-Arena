import type {
  CreateRegistrationInput,
  ListRegistrationsQuery,
  PaginatedRegistrations,
  PublicRegistration,
} from '@nforce/shared';
import { apiFetch } from '../../lib/apiClient';

function toQueryString(query: Partial<ListRegistrationsQuery> = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query) as [string, unknown][]) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

export const registrationsApi = {
  register: (input: CreateRegistrationInput) =>
    apiFetch<{ registration: PublicRegistration }>('/registrations', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  listMine: (query: Partial<ListRegistrationsQuery> = {}) =>
    apiFetch<PaginatedRegistrations>(`/registrations/mine${toQueryString(query)}`),

  listForTournament: (tournamentId: string, query: Partial<ListRegistrationsQuery> = {}) =>
    apiFetch<PaginatedRegistrations>(`/registrations/tournament/${tournamentId}${toQueryString(query)}`),

  approve: (id: string) =>
    apiFetch<{ registration: PublicRegistration }>(`/registrations/${id}/approve`, { method: 'POST' }),

  reject: (id: string) =>
    apiFetch<{ registration: PublicRegistration }>(`/registrations/${id}/reject`, { method: 'POST' }),

  withdraw: (id: string) =>
    apiFetch<{ registration: PublicRegistration }>(`/registrations/${id}/withdraw`, { method: 'POST' }),
};
