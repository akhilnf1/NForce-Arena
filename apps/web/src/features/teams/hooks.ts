import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateTeamInput,
  InviteToRosterInput,
  ListRosterQuery,
  ListTeamsQuery,
  UpdateTeamInput,
} from '@nforce/shared';
import { teamsApi } from './api';

const keys = {
  all: ['teams'] as const,
  mine: (query: Partial<ListTeamsQuery>) => ['teams', 'mine', query] as const,
  detail: (id: string) => ['teams', 'detail', id] as const,
  myRoster: (query: Partial<ListRosterQuery>) => ['teams', 'roster', 'mine', query] as const,
};

export function useMyTeams(query: Partial<ListTeamsQuery> = {}) {
  return useQuery({ queryKey: keys.mine(query), queryFn: () => teamsApi.listMine(query) });
}

export function useTeam(id: string) {
  return useQuery({ queryKey: keys.detail(id), queryFn: () => teamsApi.getById(id) });
}

export function useMyRoster(query: Partial<ListRosterQuery> = {}) {
  return useQuery({ queryKey: keys.myRoster(query), queryFn: () => teamsApi.listMyRoster(query) });
}

export function useCreateTeam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTeamInput) => teamsApi.create(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useUpdateTeam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateTeamInput }) => teamsApi.update(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useDeleteTeam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => teamsApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useInviteToRoster() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ teamId, input }: { teamId: string; input: InviteToRosterInput }) =>
      teamsApi.invite(teamId, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useRemoveFromRoster() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ teamId, rosterId }: { teamId: string; rosterId: string }) =>
      teamsApi.removeRoster(teamId, rosterId),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useAcceptInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (rosterId: string) => teamsApi.accept(rosterId),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useDeclineInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (rosterId: string) => teamsApi.decline(rosterId),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}
