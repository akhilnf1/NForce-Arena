import type { FixtureStatus, FixtureTransition } from '@nforce/shared';

/** Actions offered per status — mirrors the backend fixture state machine. */
export const ALLOWED_ACTIONS: Record<FixtureStatus, FixtureTransition[]> = {
  SCHEDULED: ['postpone', 'complete', 'cancel'],
  POSTPONED: ['resume', 'cancel'],
  COMPLETED: [],
  CANCELLED: [],
};

export const ACTION_LABELS: Record<FixtureTransition, string> = {
  postpone: 'Postpone',
  resume: 'Resume',
  complete: 'Mark complete',
  cancel: 'Cancel',
};

export const STATUS_COLOR: Record<FixtureStatus, string> = {
  SCHEDULED: '#080',
  POSTPONED: '#a60',
  COMPLETED: '#357',
  CANCELLED: '#777',
};
