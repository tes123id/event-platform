export const APP_NAME = 'EventPlatform';
export const API_PREFIX = '/api/v1';

export const USER_STATUSES = ['pending', 'approved', 'rejected', 'suspended'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const ORGANIZATION_STATUSES = ['active', 'suspended', 'archived'] as const;
export type OrganizationStatus = (typeof ORGANIZATION_STATUSES)[number];

export const MEMBER_STATUSES = ['active', 'invited', 'suspended', 'removed'] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

export const EVENT_STATUSES = [
  'draft',
  'published',
  'ongoing',
  'completed',
  'cancelled',
  'archived',
] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const EVENT_VISIBILITIES = ['public', 'unlisted', 'private'] as const;
export type EventVisibility = (typeof EVENT_VISIBILITIES)[number];

export const EVENT_LOCATION_TYPES = ['physical', 'online', 'hybrid'] as const;
export type EventLocationType = (typeof EVENT_LOCATION_TYPES)[number];

export const REGISTRATION_TYPES = ['open', 'closed'] as const;
export type RegistrationType = (typeof REGISTRATION_TYPES)[number];

export const REGISTRATION_APPROVAL_MODES = ['auto_confirm', 'manual_approval'] as const;
export type RegistrationApprovalMode = (typeof REGISTRATION_APPROVAL_MODES)[number];

export const REGISTRATION_STATUSES = [
  'pending',
  'confirmed',
  'rejected',
  'cancelled',
  'waitlisted',
] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];

export const REGISTRATION_SOURCES = ['open', 'manual', 'import'] as const;
export type RegistrationSource = (typeof REGISTRATION_SOURCES)[number];

export const SESSION_STATUSES = ['scheduled', 'completed', 'cancelled', 'archived'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const CUSTOM_FIELD_TYPES = [
  'text',
  'email',
  'phone',
  'textarea',
  'select',
  'radio',
  'checkbox',
] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

export const ATTENDANCE_METHODS = ['qr', 'manual'] as const;
export type AttendanceMethod = (typeof ATTENDANCE_METHODS)[number];

export const ATTENDANCE_ACTIONS = ['created', 'revoked', 'corrected'] as const;
export type AttendanceAction = (typeof ATTENDANCE_ACTIONS)[number];

export const IMPORT_STATUSES = [
  'uploaded',
  'validated',
  'committing',
  'committed',
  'failed',
] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

export const IMPORT_ROW_STATUSES = [
  'valid',
  'invalid',
  'duplicate',
  'imported',
  'skipped',
] as const;
export type ImportRowStatus = (typeof IMPORT_ROW_STATUSES)[number];

export const QR_TOKEN_BYTES = 32;
export const MAX_IMPORT_ROWS = 2000;
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_POSTER_BYTES = 5 * 1024 * 1024;
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
export const DEFAULT_TIMEZONE = 'Asia/Jakarta';
