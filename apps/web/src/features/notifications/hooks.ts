import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ListNotificationsQuery } from '@nforce/shared';
import { notificationsApi } from './api';

const keys = {
  all: ['notifications'] as const,
  list: (query: Partial<ListNotificationsQuery>) => ['notifications', 'list', query] as const,
  unread: ['notifications', 'unread-count'] as const,
};

export function useNotifications(query: Partial<ListNotificationsQuery> = {}) {
  return useQuery({ queryKey: keys.list(query), queryFn: () => notificationsApi.list(query) });
}

/** Unread badge count; polls periodically so the header stays roughly live. */
export function useUnreadCount(enabled = true) {
  return useQuery({
    queryKey: keys.unread,
    queryFn: () => notificationsApi.unreadCount(),
    enabled,
    refetchInterval: 60_000,
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}
