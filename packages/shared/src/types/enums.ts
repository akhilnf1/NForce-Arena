/**
 * Enum values shared between backend and frontend.
 * These MUST stay in sync with the Prisma enums in apps/api/prisma/schema.prisma.
 */

export const ROLE_NAMES = [
  'PLATFORM_ADMIN',
  'ORGANIZER',
  'PLAYER',
  'TEAM_MANAGER',
  'GROUND_OWNER',
  'UMPIRE',
] as const;
export type RoleName = (typeof ROLE_NAMES)[number];

export const TOURNAMENT_FORMATS = ['LEAGUE', 'KNOCKOUT', 'ROUND_ROBIN'] as const;
export type TournamentFormat = (typeof TOURNAMENT_FORMATS)[number];

export const TOURNAMENT_STATUSES = [
  'DRAFT',
  'PUBLISHED',
  'REGISTRATION_OPEN',
  'REGISTRATION_CLOSED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
] as const;
export type TournamentStatus = (typeof TOURNAMENT_STATUSES)[number];

export const REGISTRATION_STATUSES = ['PENDING', 'ACTIVE', 'WITHDRAWN', 'REJECTED'] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];

export const ROSTER_STATUSES = ['INVITED', 'ACTIVE', 'DECLINED', 'REMOVED'] as const;
export type RosterStatus = (typeof ROSTER_STATUSES)[number];

export const GROUND_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type GroundStatus = (typeof GROUND_STATUSES)[number];

export const BOOKING_STATUSES = ['REQUESTED', 'CONFIRMED', 'REJECTED', 'CANCELLED'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const FIXTURE_STATUSES = ['SCHEDULED', 'POSTPONED', 'COMPLETED', 'CANCELLED'] as const;
export type FixtureStatus = (typeof FIXTURE_STATUSES)[number];

export const UMPIRE_ROLES = ['MAIN', 'SQUARE_LEG', 'THIRD', 'RESERVE'] as const;
export type UmpireRole = (typeof UMPIRE_ROLES)[number];

export const ASSIGNMENT_STATUSES = ['APPLIED', 'ACCEPTED', 'DECLINED', 'WITHDRAWN'] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

export const RESULT_OUTCOMES = ['WIN', 'TIE', 'DRAW', 'NO_RESULT', 'ABANDONED'] as const;
export type ResultOutcome = (typeof RESULT_OUTCOMES)[number];

export const NOTIFICATION_CHANNELS = ['EMAIL', 'IN_APP'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_STATUSES = ['UNREAD', 'READ'] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];
