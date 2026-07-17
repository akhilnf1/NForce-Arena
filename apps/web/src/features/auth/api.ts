import type {
  AuthResponse,
  LoginInput,
  PublicUser,
  RegisterInput,
  ResetPasswordInput,
} from '@nforce/shared';
import { apiFetch } from '../../lib/apiClient';

export const authApi = {
  register: (input: RegisterInput) =>
    apiFetch<{ user: PublicUser }>('/auth/register', { method: 'POST', body: JSON.stringify(input) }),

  login: (input: LoginInput) =>
    apiFetch<AuthResponse>('/auth/login', { method: 'POST', body: JSON.stringify(input) }),

  verifyEmail: (token: string) =>
    apiFetch<{ ok: true }>('/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) }),

  requestPasswordReset: (email: string) =>
    apiFetch<{ ok: true }>('/auth/request-password-reset', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  resetPassword: (input: ResetPasswordInput) =>
    apiFetch<{ ok: true }>('/auth/reset-password', { method: 'POST', body: JSON.stringify(input) }),

  me: () => apiFetch<{ user: PublicUser }>('/auth/me'),
};
