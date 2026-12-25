import { z } from 'zod';
import { MEMBER_STATUSES, ORGANIZATION_STATUSES } from './constants';
import { CUSTOM_ROLE_PERMISSION_KEYS, ROLE_KEYS } from './permissions';

export const ORGANIZATION_ROLE_KEYS = [
  ROLE_KEYS.ORG_OWNER,
  ROLE_KEYS.ORG_MANAGER,
  ROLE_KEYS.EVENT_STAFF,
  ROLE_KEYS.CHECKIN_OPERATOR,
] as const;

export const INVITABLE_ROLE_KEYS = [
  ROLE_KEYS.ORG_MANAGER,
  ROLE_KEYS.EVENT_STAFF,
  ROLE_KEYS.CHECKIN_OPERATOR,
] as const;

export const organizationRoleSchema = z.enum(ORGANIZATION_ROLE_KEYS);
export const roleScopeSchema = z.enum(['platform', 'organization', 'event']);
export const invitableRoleSchema = z.enum(INVITABLE_ROLE_KEYS);
export const organizationStatusSchema = z.enum(ORGANIZATION_STATUSES);
export const memberStatusSchema = z.enum(MEMBER_STATUSES);

export type OrganizationRoleKey = (typeof ORGANIZATION_ROLE_KEYS)[number];
export type InvitableRoleKey = (typeof INVITABLE_ROLE_KEYS)[number];

export const organizationMembershipSchema = z.object({
  id: z.string(),
  roleKey: z.string(),
  roleName: z.string(),
  roleScope: roleScopeSchema,
  permissions: z.array(z.string()),
  status: memberStatusSchema,
  joinedAt: z.string(),
});

export const organizationSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  logoUrl: z.string().nullable(),
  contactEmail: z.string().nullable(),
  status: organizationStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  membership: organizationMembershipSchema.optional(),
});

export type OrganizationSummary = z.infer<typeof organizationSummarySchema>;

export const organizationDetailSchema = organizationSummarySchema.extend({
  permissions: z.array(z.string()),
});

export type OrganizationDetail = z.infer<typeof organizationDetailSchema>;

export const organizationMemberSchema = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string(),
  email: z.string(),
  roleKey: z.string(),
  roleName: z.string(),
  status: memberStatusSchema,
  joinedAt: z.string(),
});

export type OrganizationMember = z.infer<typeof organizationMemberSchema>;

export const organizationInvitationStatusSchema = z.enum([
  'pending',
  'accepted',
  'revoked',
  'expired',
]);

export const organizationInvitationSchema = z.object({
  id: z.string(),
  email: z.string(),
  roleKey: z.string(),
  roleName: z.string(),
  status: organizationInvitationStatusSchema,
  expiresAt: z.string(),
  createdAt: z.string(),
  acceptedAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  invitedBy: z
    .object({
      name: z.string(),
      email: z.string(),
    })
    .nullable(),
});

export type OrganizationInvitation = z.infer<typeof organizationInvitationSchema>;

export const customRolePermissionSchema = z.enum(CUSTOM_ROLE_PERMISSION_KEYS);

export const customRoleSchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  isSystem: z.boolean(),
  permissions: z.array(z.string()),
});

export type CustomRole = z.infer<typeof customRoleSchema>;

const customRolePermissionsSchema = z
  .array(customRolePermissionSchema)
  .min(1)
  .max(CUSTOM_ROLE_PERMISSION_KEYS.length)
  .refine((permissions) => new Set(permissions).size === permissions.length, {
    message: 'Permission tidak boleh duplikat.',
  })
  .refine((permissions) => permissions.includes('organization.view'), {
    message: 'Izin melihat organisasi wajib dipilih.',
  });

export const createCustomRoleRequestSchema = z.object({
  name: z.string().trim().min(2).max(80),
  permissions: customRolePermissionsSchema,
});

export const updateCustomRoleRequestSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  permissions: customRolePermissionsSchema.optional(),
});

export type CreateCustomRoleRequest = z.infer<typeof createCustomRoleRequestSchema>;
export type UpdateCustomRoleRequest = z.infer<typeof updateCustomRoleRequestSchema>;

const safeLogoUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((value) => {
    if (!value) return true;
    if (value.startsWith('/uploads/'))
      return /^\/uploads\/[a-z0-9/_\-.]+\.(png|jpe?g|webp|gif|svg|ico)$/i.test(value);
    try {
      const url = new URL(value);
      return url.protocol === 'https:' || url.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'URL logo tidak valid.');

export const createOrganizationRequestSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug hanya boleh huruf kecil, angka, dan tanda hubung.')
    .optional(),
  description: z.string().trim().max(2000).optional(),
  logoUrl: safeLogoUrlSchema.optional(),
  contactEmail: z.string().trim().email().max(200).optional(),
});

export type CreateOrganizationRequest = z.infer<typeof createOrganizationRequestSchema>;

export const updateOrganizationRequestSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  logoUrl: safeLogoUrlSchema.nullable().optional(),
  contactEmail: z.string().trim().email().max(200).nullable().optional(),
});

export type UpdateOrganizationRequest = z.infer<typeof updateOrganizationRequestSchema>;

export const inviteMemberRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  roleKey: z.string().trim().min(1).max(100),
});

export type InviteMemberRequest = z.infer<typeof inviteMemberRequestSchema>;

export const updateMemberRoleRequestSchema = z.object({
  roleKey: z.string().trim().min(1).max(100),
});

export type UpdateMemberRoleRequest = z.infer<typeof updateMemberRoleRequestSchema>;

export const transferOwnerRequestSchema = z.object({
  memberId: z.string().min(1),
  password: z.string().min(1),
});

export type TransferOwnerRequest = z.infer<typeof transferOwnerRequestSchema>;
