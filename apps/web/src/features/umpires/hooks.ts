import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApplyToFixtureInput, AssignUmpireInput, ListAssignmentsQuery } from '@nforce/shared';
import { umpiresApi } from './api';

const keys = {
  all: ['umpires'] as const,
  mine: (query: Partial<ListAssignmentsQuery>) => ['umpires', 'mine', query] as const,
  forFixture: (fixtureId: string, query: Partial<ListAssignmentsQuery>) =>
    ['umpires', 'fixture', fixtureId, query] as const,
};

export function useMyAssignments(query: Partial<ListAssignmentsQuery> = {}) {
  return useQuery({ queryKey: keys.mine(query), queryFn: () => umpiresApi.listMine(query) });
}

export function useFixtureAssignments(fixtureId: string, query: Partial<ListAssignmentsQuery> = {}) {
  return useQuery({
    queryKey: keys.forFixture(fixtureId, query),
    queryFn: () => umpiresApi.listForFixture(fixtureId, query),
    enabled: !!fixtureId,
  });
}

export function useApplyToFixture() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ApplyToFixtureInput) => umpiresApi.apply(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useAssignUmpire() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AssignUmpireInput) => umpiresApi.assign(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useAcceptAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => umpiresApi.accept(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useDeclineAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => umpiresApi.decline(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useWithdrawAssignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => umpiresApi.withdraw(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}
