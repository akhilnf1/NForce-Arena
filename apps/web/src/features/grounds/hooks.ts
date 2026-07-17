import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateGroundInput, ListGroundsQuery, UpdateGroundInput } from '@nforce/shared';
import { groundsApi } from './api';

const keys = {
  all: ['grounds'] as const,
  list: (query: Partial<ListGroundsQuery>) => ['grounds', 'list', query] as const,
  mine: (query: Partial<ListGroundsQuery>) => ['grounds', 'mine', query] as const,
  detail: (id: string) => ['grounds', 'detail', id] as const,
};

export function useGrounds(query: Partial<ListGroundsQuery> = {}) {
  return useQuery({ queryKey: keys.list(query), queryFn: () => groundsApi.list(query) });
}

export function useMyGrounds(query: Partial<ListGroundsQuery> = {}) {
  return useQuery({ queryKey: keys.mine(query), queryFn: () => groundsApi.listMine(query) });
}

export function useGround(id: string) {
  return useQuery({ queryKey: keys.detail(id), queryFn: () => groundsApi.getPublic(id) });
}

export function useCreateGround() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateGroundInput) => groundsApi.create(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useUpdateGround() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateGroundInput }) => groundsApi.update(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useDeleteGround() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => groundsApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}
