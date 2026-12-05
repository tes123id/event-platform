import { z } from 'zod';
import {
  CUSTOM_FIELD_TYPES,
  EVENT_LOCATION_TYPES,
  EVENT_STATUSES,
  EVENT_VISIBILITIES,
  REGISTRATION_APPROVAL_MODES,
  REGISTRATION_TYPES,
  SESSION_STATUSES,
} from './constants';
import { ROLE_KEYS } from './permissions';

export const EVENT_STAFF_ROLE_KEYS = [ROLE_KEYS.EVENT_STAFF, ROLE_KEYS.CHECKIN_OPERATOR] as const;

export const eventStaffRoleSchema = z.enum(EVENT_STAFF_ROLE_KEYS);
export type EventStaffRoleKey = (typeof EVENT_STAFF_ROLE_KEYS)[number];

export const eventLocationTypeSchema = z.enum(EVENT_LOCATION_TYPES);
export const eventVisibilitySchema = z.enum(EVENT_VISIBILITIES);
export const eventStatusSchema = z.enum(EVENT_STATUSES);
export const registrationTypeSchema = z.enum(REGISTRATION_TYPES);
export const registrationApprovalModeSchema = z.enum(REGISTRATION_APPROVAL_MODES);
export const sessionStatusSchema = z.enum(SESSION_STATUSES);
export const customFieldTypeSchema = z.enum(CUSTOM_FIELD_TYPES);

export const eventCategorySchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
});

export type EventCategory = z.infer<typeof eventCategorySchema>;

export const eventSummarySchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  categoryId: z.string().nullable(),
  categoryName: z.string().nullable(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  posterUrl: z.string().nullable(),
  locationType: eventLocationTypeSchema,
  locationName: z.string().nullable(),
  address: z.string().nullable(),
  onlineUrl: z.string().nullable(),
  timezone: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  capacity: z.number().int().nullable(),
  registrationType: registrationTypeSchema,
  registrationApprovalMode: registrationApprovalModeSchema,
  sessionRsvpEnabled: z.boolean(),
  visibility: eventVisibilitySchema,
  status: eventStatusSchema,
  registrationOpensAt: z.string().nullable(),
  registrationClosesAt: z.string().nullable(),
  publishedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  sessionCount: z.number().int().nonnegative().optional(),
});

export type EventSummary = z.infer<typeof eventSummarySchema>;

export const eventSessionSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  location: z.string().nullable(),
  startsAt: z.string(),
  endsAt: z.string(),
  capacity: z.number().int().nullable(),
  rsvpCount: z.number().int().nonnegative(),
  status: sessionStatusSchema,
  checkinOpensAt: z.string().nullable(),
  checkinClosesAt: z.string().nullable(),
  sortOrder: z.number().int(),
  isRequired: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type EventSession = z.infer<typeof eventSessionSchema>;

export const eventStaffSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  userId: z.string(),
  name: z.string(),
  email: z.string(),
  roleKey: eventStaffRoleSchema,
  allSessions: z.boolean(),
  sessionIds: z.array(z.string()),
  createdAt: z.string(),
});

export type EventStaffMember = z.infer<typeof eventStaffSchema>;

export const eventCustomFieldSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  label: z.string(),
  fieldKey: z.string(),
  fieldType: customFieldTypeSchema,
  options: z.array(z.string()),
  isRequired: z.boolean(),
  sortOrder: z.number().int(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type EventCustomField = z.infer<typeof eventCustomFieldSchema>;

export const eventOrganizationSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  logoUrl: z.string().nullable(),
  contactEmail: z.string().nullable(),
});

export type EventOrganization = z.infer<typeof eventOrganizationSchema>;

export const eventDetailSchema = eventSummarySchema.extend({
  organization: eventOrganizationSchema,
  permissions: z.array(z.string()),
  sessions: z.array(eventSessionSchema),
});

export type EventDetail = z.infer<typeof eventDetailSchema>;

export const publicEventSummarySchema = eventSummarySchema.extend({
  organization: eventOrganizationSchema,
});

export type PublicEventSummary = z.infer<typeof publicEventSummarySchema>;

export const publicEventSchema = eventSummarySchema.extend({
  organization: eventOrganizationSchema,
  sessions: z.array(eventSessionSchema),
  registration: z.object({
    open: z.boolean(),
    state: z.string(),
    message: z.string(),
    registeredCount: z.number().int().nonnegative(),
    capacity: z.number().int().nullable(),
    opensAt: z.string().nullable(),
    closesAt: z.string().nullable(),
  }),
});

export type PublicEvent = z.infer<typeof publicEventSchema>;

const eventBaseSchema = z.object({
  name: z.string().trim().min(2).max(160),
  categoryId: z.string().nullable().optional(),
  description: z.string().trim().max(5000).nullable().optional(),
  posterUrl: z.string().trim().max(500).nullable().optional(),
  locationType: eventLocationTypeSchema,
  locationName: z.string().trim().max(200).nullable().optional(),
  address: z.string().trim().max(1000).nullable().optional(),
  onlineUrl: z.string().trim().max(500).nullable().optional(),
  timezone: z.string().trim().min(1).max(80).default('Asia/Jakarta'),
  startsAt: z.string().min(1),
  endsAt: z.string().min(1),
  capacity: z.number().int().positive().nullable().optional(),
  registrationType: registrationTypeSchema,
  registrationApprovalMode: registrationApprovalModeSchema.default('auto_confirm'),
  sessionRsvpEnabled: z.boolean().default(false),
  visibility: eventVisibilitySchema.default('unlisted'),
  registrationOpensAt: z.string().nullable().optional(),
  registrationClosesAt: z.string().nullable().optional(),
});

export const createEventRequestSchema = eventBaseSchema;
export type CreateEventRequest = z.infer<typeof createEventRequestSchema>;

export const updateEventRequestSchema = eventBaseSchema.partial();
export type UpdateEventRequest = z.infer<typeof updateEventRequestSchema>;

export const cancelEventRequestSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export type CancelEventRequest = z.infer<typeof cancelEventRequestSchema>;

export const deletionReasonRequestSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export type DeletionReasonRequest = z.infer<typeof deletionReasonRequestSchema>;

const sessionBaseSchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).nullable().optional(),
  location: z.string().trim().max(200).nullable().optional(),
  startsAt: z.string().min(1),
  endsAt: z.string().min(1),
  capacity: z.number().int().positive().nullable().optional(),
  checkinOpensAt: z.string().nullable().optional(),
  checkinClosesAt: z.string().nullable().optional(),
  isRequired: z.boolean().optional(),
});

export const createSessionRequestSchema = sessionBaseSchema;
export type CreateSessionRequest = z.infer<typeof createSessionRequestSchema>;

export const updateSessionRequestSchema = sessionBaseSchema.partial();
export type UpdateSessionRequest = z.infer<typeof updateSessionRequestSchema>;

export const reorderSessionsRequestSchema = z.object({
  sessionIds: z.array(z.string().min(1)).min(1),
});

export type ReorderSessionsRequest = z.infer<typeof reorderSessionsRequestSchema>;

export const assignStaffRequestSchema = z.object({
  userId: z.string().min(1),
  roleKey: eventStaffRoleSchema,
  allSessions: z.boolean().default(true),
  sessionIds: z.array(z.string().min(1)).optional(),
});

export type AssignStaffRequest = z.infer<typeof assignStaffRequestSchema>;

export const updateStaffRequestSchema = z.object({
  roleKey: eventStaffRoleSchema.optional(),
  allSessions: z.boolean().optional(),
  sessionIds: z.array(z.string().min(1)).optional(),
});

export type UpdateStaffRequest = z.infer<typeof updateStaffRequestSchema>;

const customFieldBaseSchema = z.object({
  label: z.string().trim().min(1).max(120),
  fieldKey: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9_]+$/, 'Field key hanya boleh huruf kecil, angka, dan underscore.'),
  fieldType: customFieldTypeSchema,
  options: z.array(z.string().trim().min(1).max(120)).default([]),
  isRequired: z.boolean().default(false),
  sortOrder: z.number().int().min(0).optional(),
});

export const createCustomFieldRequestSchema = customFieldBaseSchema;
export type CreateCustomFieldRequest = z.infer<typeof createCustomFieldRequestSchema>;

export const updateCustomFieldRequestSchema = customFieldBaseSchema.partial();
export type UpdateCustomFieldRequest = z.infer<typeof updateCustomFieldRequestSchema>;
