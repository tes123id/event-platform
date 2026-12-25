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

const quotaSchema = z.union([z.literal(null), z.number().int().min(1)]);

export const organizationPermissionSchema = z
  .object({
    canCreateOrganization: z.boolean(),
    // null = unlimited. When canCreateOrganization is false, values are ignored/cleared.
    maxOrganizations: quotaSchema.optional(),
    maxActiveEvents: quotaSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.canCreateOrganization) {
      // When granting, defaults apply if omitted; explicit null means unlimited.
      if (
        value.maxOrganizations !== undefined &&
        value.maxOrganizations !== null &&
        value.maxOrganizations < 1
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['maxOrganizations'],
          message: 'Minimal 1.',
        });
      }
      if (
        value.maxActiveEvents !== undefined &&
        value.maxActiveEvents !== null &&
        value.maxActiveEvents < 1
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['maxActiveEvents'],
          message: 'Minimal 1.',
        });
      }
    }
  });

export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;
export type ModerationReason = z.infer<typeof moderationReasonSchema>;
