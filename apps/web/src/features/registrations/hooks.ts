import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateRegistrationInput, ListRegistrationsQuery } from '@nforce/shared';
import { registrationsApi } from './api';

const keys = {
  all: ['registrations'] as const,
  mine: (query: Partial<ListRegistrationsQuery>) => ['registrations', 'mine', query] as const,
  forTournament: (tournamentId: string) => ['registrations', 'tournament', tournamentId] as const,
};

export function useMyRegistrations(query: Partial<ListRegistrationsQuery> = {}) {
  return useQuery({ queryKey: keys.mine(query), queryFn: () => registrationsApi.listMine(query) });
}

export function useTournamentRegistrations(tournamentId: string, enabled: boolean) {
  return useQuery({
    queryKey: keys.forTournament(tournamentId),
    queryFn: () => registrationsApi.listForTournament(tournamentId),
    enabled,
  });
}

export function useRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateRegistrationInput) => registrationsApi.register(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useApproveRegistration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => registrationsApi.approve(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useRejectRegistration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => registrationsApi.reject(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useWithdrawRegistration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => registrationsApi.withdraw(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}
