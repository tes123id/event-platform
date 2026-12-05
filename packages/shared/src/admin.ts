import { z } from 'zod';
import { brandingAssetSchema, platformNameSchema } from './branding';
import { EVENT_STATUSES, ORGANIZATION_STATUSES } from './constants';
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
  visibility: string;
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

export const platformSettingsSchema = z.object({
  platformName: platformNameSchema,
  supportEmail: z.string().trim().email(),
  defaultEventTimezone: z.string().trim().min(1).max(80),
  registrationEnabled: z.boolean(),
  whatsappEnabled: z.boolean().default(true),
  logoLightUrl: brandingAssetSchema,
  logoDarkUrl: brandingAssetSchema,
  faviconUrl: brandingAssetSchema,
});

export type PlatformSettings = z.infer<typeof platformSettingsSchema>;
