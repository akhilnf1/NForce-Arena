import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateBookingInput, ListBookingsQuery } from '@nforce/shared';
import { bookingsApi } from './api';

const keys = {
  all: ['bookings'] as const,
  mine: (query: Partial<ListBookingsQuery>) => ['bookings', 'mine', query] as const,
  incoming: (query: Partial<ListBookingsQuery>) => ['bookings', 'incoming', query] as const,
  detail: (id: string) => ['bookings', 'detail', id] as const,
};

export function useMyBookings(query: Partial<ListBookingsQuery> = {}) {
  return useQuery({ queryKey: keys.mine(query), queryFn: () => bookingsApi.listMine(query) });
}

export function useIncomingBookings(query: Partial<ListBookingsQuery> = {}) {
  return useQuery({ queryKey: keys.incoming(query), queryFn: () => bookingsApi.listIncoming(query) });
}

export function useCreateBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateBookingInput) => bookingsApi.create(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useConfirmBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => bookingsApi.confirm(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useRejectBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => bookingsApi.reject(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useCancelBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => bookingsApi.cancel(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}
