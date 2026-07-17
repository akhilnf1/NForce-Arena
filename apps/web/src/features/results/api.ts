import type { EnterResultInput, PublicResult, TournamentStandings } from '@nforce/shared';
import { apiFetch } from '../../lib/apiClient';

export const resultsApi = {
  getForFixture: (fixtureId: string) =>
    apiFetch<{ result: PublicResult | null }>(`/results/fixture/${fixtureId}`),

  enter: (fixtureId: string, input: EnterResultInput) =>
    apiFetch<{ result: PublicResult }>(`/results/fixture/${fixtureId}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    }),

  standings: (tournamentId: string) =>
    apiFetch<TournamentStandings>(`/results/tournament/${tournamentId}/standings`),
};
