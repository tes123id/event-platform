import { z } from 'zod';
import { brandingAssetSchema, platformNameSchema } from './branding';
import {
  EVENT_STATUSES,
  ORGANIZATION_STATUSES,
  type EventLocationType,
  type EventVisibility,
  type RegistrationApprovalMode,
  type RegistrationType,
} from './constants';
import { paginationMetaSchema, paginationQuerySchema } from './schemas';

export const adminOrganizationsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(ORGANIZATION_STATUSES).optional(),
  search: z.string().trim().max(120).optional(),
});

export type AdminOrganizationsQuery = z.infer<typeof adminOrganizationsQuerySchema>;

export interface AdminOrganizationRow {
  id: string;
  name: string;
  slug: string;
  status: (typeof ORGANIZATION_STATUSES)[number];
  contactEmail: string | null;
  createdAt: string;
  memberCount: number;
  eventCount: number;
  registrationCount: number;
}

export interface AdminOrganizationsResult {
  items: AdminOrganizationRow[];
  meta: z.infer<typeof paginationMetaSchema>;
}

export const adminEventsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(EVENT_STATUSES).optional(),
  organizationId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
});

export type AdminEventsQuery = z.infer<typeof adminEventsQuerySchema>;

export interface AdminEventRow {
  id: string;
  name: string;
  slug: string;
  status: (typeof EVENT_STATUSES)[number];
  visibility: EventVisibility;
  startsAt: string;
  endsAt: string;
  timezone: string;
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  registrations: number;
  confirmed: number;
  checkedIn: number;
}

export interface AdminEventsResult {
  items: AdminEventRow[];
  meta: z.infer<typeof paginationMetaSchema>;
}

export interface AdminEventDetail extends AdminEventRow {
  description: string | null;
  posterUrl: string | null;
  categoryName: string | null;
  locationType: EventLocationType;
  locationName: string | null;
  address: string | null;
  onlineUrl: string | null;
  capacity: number | null;
  registrationType: RegistrationType;
  registrationApprovalMode: RegistrationApprovalMode;
  registrationOpensAt: string | null;
  registrationClosesAt: string | null;
  publishedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  sessionCount: number;
  organization: {
    id: string;
    name: string;
    slug: string;
    logoUrl: string | null;
    contactEmail: string | null;
  };
}

export const platformSettingsSchema = z.object({
  platformName: platformNameSchema,
  supportEmail: z.string().trim().email(),
  defaultEventTimezone: z.string().trim().min(1).max(80),
  registrationEnabled: z.boolean(),
  whatsappEnabled: z.boolean().default(true),
  emailSessionId: z.string().trim().max(100).default(''),
  whatsappSessionId: z.string().trim().max(100).default(''),
  logoLightUrl: brandingAssetSchema,
  logoDarkUrl: brandingAssetSchema,
  faviconUrl: brandingAssetSchema,
});

export type PlatformSettings = z.infer<typeof platformSettingsSchema>;

export const notificationChannelSchema = z.enum(['WHATSAPP', 'TELEGRAM', 'EMAIL', 'FCM']);
export const notificationSessionStatusSchema = z.enum([
  'INIT',
  'QR_PENDING',
  'CONNECTED',
  'DISCONNECTED',
  'ERROR',
]);

export const notificationSessionSchema = z.object({
  id: z.string(),
  name: z.string(),
  channel: notificationChannelSchema,
  status: notificationSessionStatusSchema,
  identifier: z.string().nullable(),
  lastConnected: z.string().nullable(),
});

export type NotificationSession = z.infer<typeof notificationSessionSchema>;

export const notificationSessionListSchema = z.object({
  items: z.array(notificationSessionSchema),
  configured: z.boolean(),
});

export type NotificationSessionList = z.infer<typeof notificationSessionListSchema>;
