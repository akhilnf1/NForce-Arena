import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateTournamentInput,
  ListTournamentsQuery,
  TournamentTransition,
  UpdateTournamentInput,
} from '@nforce/shared';
import { tournamentsApi } from './api';

const keys = {
  all: ['tournaments'] as const,
  list: (query: Partial<ListTournamentsQuery>) => ['tournaments', 'list', query] as const,
  mine: (query: Partial<ListTournamentsQuery>) => ['tournaments', 'mine', query] as const,
  detail: (id: string) => ['tournaments', 'detail', id] as const,
};

export function useTournaments(query: Partial<ListTournamentsQuery> = {}) {
  return useQuery({ queryKey: keys.list(query), queryFn: () => tournamentsApi.list(query) });
}

export function useMyTournaments(query: Partial<ListTournamentsQuery> = {}) {
  return useQuery({ queryKey: keys.mine(query), queryFn: () => tournamentsApi.listMine(query) });
}

export function useTournament(id: string | undefined, opts: { own?: boolean } = {}) {
  return useQuery({
    queryKey: keys.detail(id ?? ''),
    queryFn: () => (opts.own ? tournamentsApi.getMine(id!) : tournamentsApi.get(id!)),
    enabled: Boolean(id),
  });
}

export function useCreateTournament() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTournamentInput) => tournamentsApi.create(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useUpdateTournament(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateTournamentInput) => tournamentsApi.update(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useDeleteTournament() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => tournamentsApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useTransitionTournament(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (action: TournamentTransition) => tournamentsApi.transition(id, action),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}
