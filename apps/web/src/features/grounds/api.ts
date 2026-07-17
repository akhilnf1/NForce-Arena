import type {
  CreateGroundInput,
  ListGroundsQuery,
  PaginatedGrounds,
  PublicGround,
  UpdateGroundInput,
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

export const groundsApi = {
  list: (query: Partial<ListGroundsQuery> = {}) =>
    apiFetch<PaginatedGrounds>(`/grounds${toQueryString(query)}`),

  getPublic: (id: string) => apiFetch<{ ground: PublicGround }>(`/grounds/${id}`),

  listMine: (query: Partial<ListGroundsQuery> = {}) =>
    apiFetch<PaginatedGrounds>(`/grounds/mine${toQueryString(query)}`),

  create: (input: CreateGroundInput) =>
    apiFetch<{ ground: PublicGround }>('/grounds', { method: 'POST', body: JSON.stringify(input) }),

  update: (id: string, input: UpdateGroundInput) =>
    apiFetch<{ ground: PublicGround }>(`/grounds/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),

  remove: (id: string) => apiFetch<void>(`/grounds/${id}`, { method: 'DELETE' }),
};
