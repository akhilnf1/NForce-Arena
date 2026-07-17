/**
 * Thin fetch wrapper. All backend calls go through here so auth headers and
 * the error envelope are handled in one place.
 */
const BASE_URL = '/api';

export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

let accessToken: string | null = null;
export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);

  const res = await fetch(`${BASE_URL}${path}`, { ...init, headers });
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const body = isJson ? await res.json() : null;

  if (!res.ok) {
    const err: ApiError = body?.error ?? { code: 'UNKNOWN', message: res.statusText };
    throw err;
  }
  return body as T;
}
