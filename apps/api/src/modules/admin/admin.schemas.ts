import { USER_STATUSES } from '@event-platform/shared';
import { z } from 'zod';

export const adminUsersQuerySchema = z.object({
  status: z.enum(USER_STATUSES).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const moderationReasonSchema = z.object({
  reason: z.string().trim().min(3, 'Alasan minimal 3 karakter.').max(500),
});

export const organizationPermissionSchema = z.object({
  canCreateOrganization: z.boolean(),
});

export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;
export type ModerationReason = z.infer<typeof moderationReasonSchema>;
