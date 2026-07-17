import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EnterResultInput } from '@nforce/shared';
import { resultsApi } from './api';

const keys = {
  fixtureResult: (fixtureId: string) => ['results', 'fixture', fixtureId] as const,
  standings: (tournamentId: string) => ['results', 'standings', tournamentId] as const,
};

export function useFixtureResult(fixtureId: string) {
  return useQuery({
    queryKey: keys.fixtureResult(fixtureId),
    queryFn: () => resultsApi.getForFixture(fixtureId),
    enabled: !!fixtureId,
  });
}

export function useStandings(tournamentId: string) {
  return useQuery({
    queryKey: keys.standings(tournamentId),
    queryFn: () => resultsApi.standings(tournamentId),
    enabled: !!tournamentId,
  });
}

export function useEnterResult(fixtureId: string, tournamentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: EnterResultInput) => resultsApi.enter(fixtureId, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.fixtureResult(fixtureId) });
      qc.invalidateQueries({ queryKey: keys.standings(tournamentId) });
      qc.invalidateQueries({ queryKey: ['fixtures'] }); // fixture is now COMPLETED
    },
  });
}
