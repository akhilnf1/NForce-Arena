import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateFixtureInput, FixtureTransition, ListFixturesQuery, UpdateFixtureInput } from '@nforce/shared';
import { fixturesApi } from './api';

const keys = {
  all: ['fixtures'] as const,
  forTournament: (tournamentId: string, query: Partial<ListFixturesQuery>) =>
    ['fixtures', 'tournament', tournamentId, query] as const,
  mine: (query: Partial<ListFixturesQuery>) => ['fixtures', 'mine', query] as const,
  detail: (id: string) => ['fixtures', 'detail', id] as const,
};

export function useTournamentFixtures(tournamentId: string, query: Partial<ListFixturesQuery> = {}) {
  return useQuery({
    queryKey: keys.forTournament(tournamentId, query),
    queryFn: () => fixturesApi.listForTournament(tournamentId, query),
    enabled: !!tournamentId,
  });
}

export function useMyFixtures(query: Partial<ListFixturesQuery> = {}) {
  return useQuery({ queryKey: keys.mine(query), queryFn: () => fixturesApi.listMine(query) });
}

export function useCreateFixture() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateFixtureInput) => fixturesApi.create(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useUpdateFixture() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateFixtureInput }) => fixturesApi.update(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

// Cancelling/deleting a fixture cascades on the backend — it detaches the ground
// booking and releases umpire assignments — so refresh those caches too.
function invalidateFixtureCascade(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: keys.all });
  qc.invalidateQueries({ queryKey: ['umpires'] });
  qc.invalidateQueries({ queryKey: ['bookings'] });
}

export function useTransitionFixture() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: FixtureTransition }) => fixturesApi.transition(id, action),
    onSuccess: () => invalidateFixtureCascade(qc),
  });
}

export function useDeleteFixture() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => fixturesApi.remove(id),
    onSuccess: () => invalidateFixtureCascade(qc),
  });
}
