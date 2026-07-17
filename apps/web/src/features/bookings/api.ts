import type {
  CreateBookingInput,
  ListBookingsQuery,
  PaginatedBookings,
  PublicBooking,
} from '@nforce/shared';
import { apiFetch } from '../../lib/apiClient';

function toQueryString(query: Record<string, unknown> = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

export const bookingsApi = {
  listMine: (query: Partial<ListBookingsQuery> = {}) =>
    apiFetch<PaginatedBookings>(`/bookings/mine${toQueryString(query)}`),

  listIncoming: (query: Partial<ListBookingsQuery> = {}) =>
    apiFetch<PaginatedBookings>(`/bookings/incoming${toQueryString(query)}`),

  get: (id: string) => apiFetch<{ booking: PublicBooking }>(`/bookings/${id}`),

  create: (input: CreateBookingInput) =>
    apiFetch<{ booking: PublicBooking }>('/bookings', { method: 'POST', body: JSON.stringify(input) }),

  confirm: (id: string) =>
    apiFetch<{ booking: PublicBooking }>(`/bookings/${id}/confirm`, { method: 'POST' }),

  reject: (id: string) =>
    apiFetch<{ booking: PublicBooking }>(`/bookings/${id}/reject`, { method: 'POST' }),

  cancel: (id: string) =>
    apiFetch<{ booking: PublicBooking }>(`/bookings/${id}/cancel`, { method: 'POST' }),
};
