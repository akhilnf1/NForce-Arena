import type { TournamentStatus, TournamentTransition } from '@nforce/shared';

/**
 * Mirror of the server-side state machine, used only to decide which action
 * buttons to show. The API is the source of truth and re-validates every call.
 */
export const ALLOWED_ACTIONS: Record<TournamentStatus, TournamentTransition[]> = {
  DRAFT: ['publish', 'cancel'],
  PUBLISHED: ['openRegistration', 'cancel'],
  REGISTRATION_OPEN: ['closeRegistration', 'cancel'],
  REGISTRATION_CLOSED: ['start', 'openRegistration', 'cancel'],
  IN_PROGRESS: ['complete', 'cancel'],
  COMPLETED: [],
  CANCELLED: [],
};

export const ACTION_LABELS: Record<TournamentTransition, string> = {
  publish: 'Publish',
  openRegistration: 'Open registration',
  closeRegistration: 'Close registration',
  start: 'Start tournament',
  complete: 'Mark completed',
  cancel: 'Cancel',
};
