import type {
  AuthUser,
  CreateOrganizationRequest,
  InviteMemberRequest,
  OrganizationDetail,
  OrganizationInvitation,
  OrganizationMember,
  OrganizationSummary,
  PermissionKey,
  RoleScope,
  TransferOwnerRequest,
  UpdateMemberRoleRequest,
  UpdateOrganizationRequest,
} from '@event-platform/shared';
import {
  INVITABLE_ROLE_KEYS,
  ROLE_DEFINITIONS,
  ROLE_KEYS,
  ROLE_PERMISSIONS,
} from '@event-platform/shared';
import { and, asc, count, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { Request } from 'express';
import { env } from '../../config/env';
import { db } from '../../db/client';
import {
  auditLogs,
  events,
  organizationInvitations,
  organizationMembers,
  organizations,
  rolePermissions,
  roles,
  users,
} from '../../db/schema';
import { AppError, ConflictError, ForbiddenError, NotFoundError } from '../../lib/app-error';
import {
  decryptToken,
  encryptToken,
  generateOpaqueToken,
  sha256Hex,
  verifyPassword,
} from '../../lib/crypto';
import { deleteUploadedImage, storeUploadedImage } from '../../lib/image-upload';
import { sendOrganizationInvitationEmail } from '../../lib/mailer';
import { createNotification } from '../notifications/notification.service';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ORGANIZATION_LOGO_DIRECTORY = 'organization-logos';

type OrganizationRow = typeof organizations.$inferSelect;
type MemberRow = typeof organizationMembers.$inferSelect;

export interface OrganizationAccess {
  organization: {
    id: string;
    name: string;
    slug: string;
    status: OrganizationRow['status'];
  };
  membership: {
    id: string;
    roleKey: string;
    roleName: string;
    roleScope: RoleScope;
    status: MemberRow['status'];
    joinedAt: Date;
    permissions: PermissionKey[];
  };
  permissions: PermissionKey[];
}

export interface AuditEntryInput {
  actorId: string;
  organizationId: string;
  entityType: string;
  entityId: string;
  action: string;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
  request?: Request;
}

export function auditEntry(input: AuditEntryInput) {
  return {
    actorId: input.actorId,
    organizationId: input.organizationId,
    entityType: input.entityType,
    entityId: input.entityId,
    action: input.action,
    beforeData: input.beforeData ?? null,
    afterData: input.afterData ?? null,
    ip: input.request?.ip ?? null,
    userAgent: input.request?.get('user-agent') ?? null,
  };
}

interface SummaryMembership {
  id: string;
  roleKey: string;
  roleName: string;
  roleScope: RoleScope;
  permissions: readonly PermissionKey[] | PermissionKey[];
  status: MemberRow['status'];
  joinedAt: Date;
}

function summaryWithAccess(
  organization: OrganizationRow,
  access: OrganizationAccess,
): OrganizationSummary {
  return toOrganizationSummary(organization, {
    id: access.membership.id,
    roleKey: access.membership.roleKey,
    roleName: access.membership.roleName,
    roleScope: access.membership.roleScope,
    permissions: access.membership.permissions,
    status: access.membership.status,
    joinedAt: access.membership.joinedAt,
  });
}

function toOrganizationSummary(
  organization: OrganizationRow,
  membership?: SummaryMembership,
): OrganizationSummary {
  return {
    id: organization.id,
    name: organization.name,
    slug: organization.slug,
    description: organization.description,
    logoUrl: organization.logoUrl,
    contactEmail: organization.contactEmail,
    status: organization.status,
    createdAt: organization.createdAt.toISOString(),
    updatedAt: organization.updatedAt.toISOString(),
    membership: membership
      ? {
          id: membership.id,
          roleKey: membership.roleKey,
          roleName: membership.roleName,
          roleScope: membership.roleScope,
          permissions: [...membership.permissions],
          status: membership.status,
          joinedAt: membership.joinedAt.toISOString(),
        }
      : undefined,
  };
}

function systemRoleName(roleKey: string): string {
  return ROLE_DEFINITIONS.find((role) => role.key === roleKey)?.name ?? roleKey;
}

async function getPermissionsByRoleId(roleIds: string[]): Promise<Map<string, PermissionKey[]>> {
  const uniqueIds = [...new Set(roleIds)];

  if (uniqueIds.length === 0) {
    return new Map();
  }

  const rows = await db
    .select({
      roleId: rolePermissions.roleId,
      permissionKey: rolePermissions.permissionKey,
    })
    .from(rolePermissions)
    .where(inArray(rolePermissions.roleId, uniqueIds));
  const result = new Map<string, PermissionKey[]>();

  for (const row of rows) {
    const current = result.get(row.roleId) ?? [];
    current.push(row.permissionKey as PermissionKey);
    result.set(row.roleId, current);
  }

  return result;
}

export interface AssignableRole {
  id: string | null;
  key: string;
  name: string;
  isSystem: boolean;
}

export async function resolveAssignableRole(
  organizationId: string,
  roleKey: string,
): Promise<AssignableRole | null> {
  const systemRole = ROLE_DEFINITIONS.find((role) => role.key === roleKey);

  if (systemRole) {
    if (!INVITABLE_ROLE_KEYS.includes(systemRole.key as (typeof INVITABLE_ROLE_KEYS)[number])) {
      return null;
    }

    return {
      id: null,
      key: systemRole.key,
      name: systemRole.name,
      isSystem: true,
    };
  }

  const rows = await db
    .select({ id: roles.id, name: roles.name })
    .from(roles)
    .where(
      and(
        eq(roles.key, roleKey),
        eq(roles.isSystem, false),
        eq(roles.organizationId, organizationId),
      ),
    )
    .limit(1);
  const role = rows[0];

  if (!role) {
    return null;
  }

  return {
    id: role.id,
    key: roleKey,
    name: role.name,
    isSystem: false,
  };
}

function toOrganizationMember(row: {
  id: string;
  userId: string;
  name: string;
  email: string;
  roleKey: string;
  roleName: string;
  status: MemberRow['status'];
  joinedAt: Date;
}): OrganizationMember {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    email: row.email,
    roleKey: row.roleKey,
    roleName: row.roleName,
    status: row.status,
    joinedAt: row.joinedAt.toISOString(),
  };
}

function invitationStatus(row: {
  acceptedAt: Date | null;
  revokedAt: Date | null;
  expiresAt: Date;
}): OrganizationInvitation['status'] {
  if (row.acceptedAt) {
    return 'accepted';
  }
  if (row.revokedAt) {
    return 'revoked';
  }
  if (row.expiresAt.getTime() <= Date.now()) {
    return 'expired';
  }
  return 'pending';
}

function toOrganizationInvitation(row: {
  id: string;
  email: string;
  roleKey: string;
  roleName: string;
  expiresAt: Date;
  createdAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  inviterName?: string | null;
  inviterEmail?: string | null;
}): OrganizationInvitation {
  return {
    id: row.id,
    email: row.email,
    roleKey: row.roleKey,
    roleName: row.roleName,
    status: invitationStatus(row),
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    invitedBy:
      row.inviterName && row.inviterEmail
        ? { name: row.inviterName, email: row.inviterEmail }
        : null,
  };
}

export function ensureOrganizationActive(status: OrganizationRow['status']): void {
  if (status === 'active') {
    return;
  }

  throw new AppError(
    403,
    status === 'suspended' ? 'ORGANIZATION_SUSPENDED' : 'ORGANIZATION_ARCHIVED',
    status === 'suspended'
      ? 'Organisasi sedang ditangguhkan dan tidak dapat melakukan perubahan.'
      : 'Organisasi sudah diarsipkan dan bersifat read-only.',
  );
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

async function findAvailableSlug(baseSlug: string, explicit: boolean): Promise<string> {
  const base = slugify(baseSlug) || 'organisasi';
  let candidate = base;

  for (let suffix = 2; suffix < 100; suffix += 1) {
    const rows = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.slug, candidate))
      .limit(1);

    if (rows.length === 0) {
      return candidate;
    }

    if (explicit) {
      throw new ConflictError('SLUG_TAKEN', 'Slug organisasi sudah digunakan.');
    }

    candidate = `${base}-${suffix}`;
  }

  return `${base}-${Date.now().toString(36)}`;
}

export async function getOrganizationAccess(
  userId: string,
  organizationId: string,
): Promise<OrganizationAccess | null> {
  const rows = await db
    .select({
      organizationId: organizations.id,
      organizationName: organizations.name,
      organizationSlug: organizations.slug,
      organizationStatus: organizations.status,
      membershipId: organizationMembers.id,
      roleKey: organizationMembers.roleKey,
      membershipStatus: organizationMembers.status,
      joinedAt: organizationMembers.joinedAt,
      roleId: roles.id,
      roleName: roles.name,
      roleScope: roles.scope,
      roleIsSystem: roles.isSystem,
      roleOrganizationId: roles.organizationId,
    })
    .from(organizationMembers)
    .innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id))
    .innerJoin(roles, eq(roles.key, organizationMembers.roleKey))
    .where(
      and(
        eq(organizationMembers.organizationId, organizationId),
        eq(organizationMembers.userId, userId),
        eq(organizationMembers.status, 'active'),
      ),
    )
    .limit(1);

  const row = rows[0];

  if (!row) {
    return null;
  }

  let permissions: PermissionKey[];

  if (row.roleIsSystem) {
    permissions = (ROLE_PERMISSIONS[row.roleKey as keyof typeof ROLE_PERMISSIONS] ??
      []) as PermissionKey[];
  } else if (row.roleOrganizationId === organizationId) {
    permissions = (await getPermissionsByRoleId([row.roleId])).get(row.roleId) ?? [];
  } else {
    permissions = [];
  }

  return {
    organization: {
      id: row.organizationId,
      name: row.organizationName,
      slug: row.organizationSlug,
      status: row.organizationStatus,
    },
    membership: {
      id: row.membershipId,
      roleKey: row.roleKey,
      roleName: row.roleName,
      roleScope: row.roleScope,
      status: row.membershipStatus,
      joinedAt: row.joinedAt,
      permissions,
    },
    permissions,
  };
}

export async function listUserOrganizations(userId: string): Promise<OrganizationSummary[]> {
  const rows = await db
    .select({
      organization: organizations,
      membership: organizationMembers,
      roleId: roles.id,
      roleName: roles.name,
      roleScope: roles.scope,
      roleIsSystem: roles.isSystem,
    })
    .from(organizationMembers)
    .innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id))
    .innerJoin(roles, eq(roles.key, organizationMembers.roleKey))
    .where(and(eq(organizationMembers.userId, userId), eq(organizationMembers.status, 'active')))
    .orderBy(desc(organizations.createdAt));

  const customRoleIds = rows.filter((row) => !row.roleIsSystem).map((row) => row.roleId);
  const permissionMap = await getPermissionsByRoleId(customRoleIds);

  return rows.map((row) =>
    toOrganizationSummary(row.organization, {
      ...row.membership,
      roleName: row.roleName,
      roleScope: row.roleScope,
      permissions: row.roleIsSystem
        ? ((ROLE_PERMISSIONS[row.membership.roleKey as keyof typeof ROLE_PERMISSIONS] ??
            []) as PermissionKey[])
        : (permissionMap.get(row.roleId) ?? []),
    }),
  );
}

export async function getOrganizationDetail(
  userId: string,
  organizationId: string,
): Promise<OrganizationDetail> {
  const access = await getOrganizationAccess(userId, organizationId);

  if (!access) {
    throw new NotFoundError('Organisasi tidak ditemukan.');
  }

  const rows = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  const organization = rows[0];

  if (!organization) {
    throw new NotFoundError('Organisasi tidak ditemukan.');
  }

  return {
    ...toOrganizationSummary(organization, {
      id: access.membership.id,
      roleKey: access.membership.roleKey,
      roleName: access.membership.roleName,
      roleScope: access.membership.roleScope,
      permissions: access.membership.permissions,
      status: access.membership.status,
      joinedAt: access.membership.joinedAt,
    }),
    permissions: access.permissions,
  };
}

async function countOwnedOrganizations(userId: string): Promise<number> {
  const rows = await db
    .select({ id: organizationMembers.organizationId })
    .from(organizationMembers)
    .innerJoin(organizations, eq(organizations.id, organizationMembers.organizationId))
    .where(
      and(
        eq(organizationMembers.userId, userId),
        eq(organizationMembers.roleKey, ROLE_KEYS.ORG_OWNER),
        eq(organizationMembers.status, 'active'),
        ne(organizations.status, 'archived'),
      ),
    );
  return rows.length;
}

async function countActiveEventsForOwner(userId: string): Promise<number> {
  const rows = await db
    .select({ count: count() })
    .from(events)
    .innerJoin(
      organizationMembers,
      and(
        eq(organizationMembers.organizationId, events.organizationId),
        eq(organizationMembers.userId, userId),
        eq(organizationMembers.roleKey, ROLE_KEYS.ORG_OWNER),
        eq(organizationMembers.status, 'active'),
      ),
    )
    .where(sql`${events.status} in ('draft', 'published', 'ongoing')`);

  return Number(rows[0]?.count ?? 0);
}

export async function getOrganizationCreationAccess(actor: AuthUser): Promise<{
  canCreateOrganization: boolean;
  maxOrganizations: number | null;
  ownedOrganizations: number;
  remainingOrganizations: number | null;
  maxActiveEvents: number | null;
  activeEventsCount: number;
  remainingActiveEvents: number | null;
}> {
  const canCreate = actor.isSuperAdmin || actor.canCreateOrganization;
  const ownedOrganizations = actor.isSuperAdmin ? 0 : await countOwnedOrganizations(actor.id);
  const activeEventsCount = actor.isSuperAdmin ? 0 : await countActiveEventsForOwner(actor.id);
  const maxOrganizations = actor.isSuperAdmin ? null : (actor.maxOrganizations ?? null);
  const maxActiveEvents = actor.isSuperAdmin ? null : (actor.maxActiveEvents ?? null);
  const remainingOrganizations =
    !canCreate || actor.isSuperAdmin || maxOrganizations === null
      ? null
      : Math.max(0, maxOrganizations - ownedOrganizations);
  const remainingActiveEvents =
    !canCreate || actor.isSuperAdmin || maxActiveEvents === null
      ? null
      : Math.max(0, maxActiveEvents - activeEventsCount);

  return {
    canCreateOrganization: canCreate,
    maxOrganizations,
    ownedOrganizations,
    remainingOrganizations,
    maxActiveEvents,
    activeEventsCount,
    remainingActiveEvents,
  };
}

export async function createOrganization(
  actor: AuthUser,
  input: CreateOrganizationRequest,
  request?: Request,
): Promise<OrganizationSummary> {
  if (!actor.isSuperAdmin) {
    if (!actor.canCreateOrganization) {
      throw new ForbiddenError(
        'Akun Anda belum memiliki izin untuk membuat organisasi.',
        'ORGANIZATION_CREATE_FORBIDDEN',
      );
    }

    const max = actor.maxOrganizations ?? 1;
    // Count inside a serializable check via transaction below; do a pre-check for friendly error.
    const owned = await countOwnedOrganizations(actor.id);
    if (owned >= max) {
      throw new ConflictError(
        'ORG_CREATION_LIMIT_REACHED',
        'Batas pembuatan organisasi sudah tercapai.',
      );
    }
  }

  const slug = await findAvailableSlug(input.slug ?? input.name, Boolean(input.slug));

  const created = await db.transaction(async (tx) => {
    // Lock owner row + re-check limit inside transaction to prevent race.
    if (!actor.isSuperAdmin) {
      const max = actor.maxOrganizations ?? 1;
      await tx.select({ id: users.id }).from(users).where(eq(users.id, actor.id)).for('update');
      const ownedRows = await tx
        .select({ id: organizationMembers.organizationId })
        .from(organizationMembers)
        .innerJoin(organizations, eq(organizations.id, organizationMembers.organizationId))
        .where(
          and(
            eq(organizationMembers.userId, actor.id),
            eq(organizationMembers.roleKey, ROLE_KEYS.ORG_OWNER),
            eq(organizationMembers.status, 'active'),
            ne(organizations.status, 'archived'),
          ),
        );
      if (ownedRows.length >= max) {
        throw new ConflictError(
          'ORG_CREATION_LIMIT_REACHED',
          'Batas pembuatan organisasi sudah tercapai.',
        );
      }
    }
    const organizationRows = await tx
      .insert(organizations)
      .values({
        name: input.name,
        slug,
        description: input.description ?? null,
        logoUrl: input.logoUrl ?? null,
        contactEmail: input.contactEmail ?? null,
        createdBy: actor.id,
      })
      .returning();

    const organization = organizationRows[0];

    if (!organization) {
      throw new Error('Gagal membuat organisasi.');
    }

    const membershipRows = await tx
      .insert(organizationMembers)
      .values({
        organizationId: organization.id,
        userId: actor.id,
        roleKey: ROLE_KEYS.ORG_OWNER,
        status: 'active',
      })
      .returning();

    const membership = membershipRows[0];

    if (!membership) {
      throw new Error('Gagal membuat membership owner.');
    }

    await tx.insert(auditLogs).values(
      auditEntry({
        actorId: actor.id,
        organizationId: organization.id,
        entityType: 'organization',
        entityId: organization.id,
        action: 'organization.create',
        afterData: { name: organization.name, slug: organization.slug },
        request,
      }),
    );

    return { organization, membership };
  });

  return toOrganizationSummary(created.organization, {
    ...created.membership,
    roleName: systemRoleName(ROLE_KEYS.ORG_OWNER),
    roleScope: 'organization',
    permissions: ROLE_PERMISSIONS[ROLE_KEYS.ORG_OWNER],
  });
}

export async function updateOrganization(
  actor: AuthUser,
  access: OrganizationAccess,
  input: UpdateOrganizationRequest,
  request?: Request,
): Promise<OrganizationSummary> {
  ensureOrganizationActive(access.organization.status);

  const currentRows = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, access.organization.id))
    .limit(1);
  const current = currentRows[0];

  if (!current) {
    throw new NotFoundError('Organisasi tidak ditemukan.');
  }

  const update: Partial<OrganizationRow> = {
    updatedAt: new Date(),
  };

  if (input.name !== undefined) {
    update.name = input.name;
  }
  if (input.description !== undefined) {
    update.description = input.description;
  }
  if (input.logoUrl !== undefined) {
    update.logoUrl = input.logoUrl;
  }
  if (input.contactEmail !== undefined) {
    update.contactEmail = input.contactEmail;
  }

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(organizations)
      .set(update)
      .where(eq(organizations.id, current.id))
      .returning();
    const organization = rows[0];

    if (!organization) {
      throw new NotFoundError('Organisasi tidak ditemukan.');
    }

    await tx.insert(auditLogs).values(
      auditEntry({
        actorId: actor.id,
        organizationId: organization.id,
        entityType: 'organization',
        entityId: organization.id,
        action: 'organization.update',
        beforeData: {
          name: current.name,
          description: current.description,
          logoUrl: current.logoUrl,
          contactEmail: current.contactEmail,
        },
        afterData: {
          name: organization.name,
          description: organization.description,
          logoUrl: organization.logoUrl,
          contactEmail: organization.contactEmail,
        },
        request,
      }),
    );

    return organization;
  });

  if (input.logoUrl !== undefined && current.logoUrl !== input.logoUrl) {
    await deleteUploadedImage(current.logoUrl, ORGANIZATION_LOGO_DIRECTORY);
  }

  return summaryWithAccess(updated, access);
}

export async function uploadOrganizationLogo(
  actor: AuthUser,
  access: OrganizationAccess,
  file: Express.Multer.File,
  request?: Request,
): Promise<OrganizationSummary> {
  ensureOrganizationActive(access.organization.status);

  const currentRows = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, access.organization.id))
    .limit(1);
  const current = currentRows[0];

  if (!current) {
    throw new NotFoundError('Organisasi tidak ditemukan.');
  }

  const logoUrl = await storeUploadedImage({
    directory: ORGANIZATION_LOGO_DIRECTORY,
    filenamePrefix: current.id,
    file,
    invalidTypeMessage: 'Logo harus berupa gambar PNG, JPG, atau WebP yang valid.',
  });

  let updated: OrganizationRow;

  try {
    updated = await db.transaction(async (tx) => {
      const rows = await tx
        .update(organizations)
        .set({ logoUrl, updatedAt: new Date() })
        .where(eq(organizations.id, current.id))
        .returning();
      const organization = rows[0];

      if (!organization) {
        throw new NotFoundError('Organisasi tidak ditemukan.');
      }

      await tx.insert(auditLogs).values(
        auditEntry({
          actorId: actor.id,
          organizationId: organization.id,
          entityType: 'organization',
          entityId: organization.id,
          action: 'organization.logo.upload',
          beforeData: { logoUrl: current.logoUrl },
          afterData: { logoUrl: organization.logoUrl },
          request,
        }),
      );

      return organization;
    });
  } catch (error) {
    await deleteUploadedImage(logoUrl, ORGANIZATION_LOGO_DIRECTORY);
    throw error;
  }

  if (current.logoUrl && current.logoUrl !== logoUrl) {
    await deleteUploadedImage(current.logoUrl, ORGANIZATION_LOGO_DIRECTORY);
  }

  return summaryWithAccess(updated, access);
}

export async function deleteOrganizationLogo(
  actor: AuthUser,
  access: OrganizationAccess,
  request?: Request,
): Promise<OrganizationSummary> {
  ensureOrganizationActive(access.organization.status);

  const currentRows = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, access.organization.id))
    .limit(1);
  const current = currentRows[0];

  if (!current) {
    throw new NotFoundError('Organisasi tidak ditemukan.');
  }

  if (!current.logoUrl) {
    return summaryWithAccess(current, access);
  }

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(organizations)
      .set({ logoUrl: null, updatedAt: new Date() })
      .where(eq(organizations.id, current.id))
      .returning();
    const organization = rows[0];

    if (!organization) {
      throw new NotFoundError('Organisasi tidak ditemukan.');
    }

    await tx.insert(auditLogs).values(
      auditEntry({
        actorId: actor.id,
        organizationId: organization.id,
        entityType: 'organization',
        entityId: organization.id,
        action: 'organization.logo.delete',
        beforeData: { logoUrl: current.logoUrl },
        afterData: { logoUrl: null },
        request,
      }),
    );

    return organization;
  });

  await deleteUploadedImage(current.logoUrl, ORGANIZATION_LOGO_DIRECTORY);
  return summaryWithAccess(updated, access);
}

export async function listOrganizationMembers(
  organizationId: string,
): Promise<OrganizationMember[]> {
  const rows = await db
    .select({
      id: organizationMembers.id,
      userId: organizationMembers.userId,
      name: users.name,
      email: users.email,
      roleKey: organizationMembers.roleKey,
      roleName: roles.name,
      status: organizationMembers.status,
      joinedAt: organizationMembers.joinedAt,
    })
    .from(organizationMembers)
    .innerJoin(users, eq(organizationMembers.userId, users.id))
    .innerJoin(roles, eq(roles.key, organizationMembers.roleKey))
    .where(
      and(
        eq(organizationMembers.organizationId, organizationId),
        ne(organizationMembers.status, 'removed'),
      ),
    )
    .orderBy(
      sql`case when ${organizationMembers.roleKey} = 'org_owner' then 0 else 1 end`,
      asc(organizationMembers.joinedAt),
    );

  return rows.map(toOrganizationMember);
}

export async function inviteOrganizationMember(
  actor: AuthUser,
  access: OrganizationAccess,
  input: InviteMemberRequest,
  request?: Request,
): Promise<{ invitation: OrganizationInvitation; inviteUrl: string; emailSent: boolean }> {
  ensureOrganizationActive(access.organization.status);

  const role = await resolveAssignableRole(access.organization.id, input.roleKey);

  if (!role) {
    throw new ConflictError('INVALID_ROLE', 'Role tersebut tidak dapat diundang ke organisasi.');
  }

  const targetUserRows = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1);
  const targetUser = targetUserRows[0];

  if (targetUser) {
    const existingMembership = await db
      .select({ id: organizationMembers.id, status: organizationMembers.status })
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.organizationId, access.organization.id),
          eq(organizationMembers.userId, targetUser.id),
        ),
      )
      .limit(1);

    if (existingMembership[0] && existingMembership[0].status !== 'removed') {
      throw new ConflictError(
        'ALREADY_MEMBER',
        'Pengguna tersebut sudah menjadi anggota organisasi.',
      );
    }
  }

  const pendingRows = await db
    .select({
      id: organizationInvitations.id,
      expiresAt: organizationInvitations.expiresAt,
    })
    .from(organizationInvitations)
    .where(
      and(
        eq(organizationInvitations.organizationId, access.organization.id),
        eq(organizationInvitations.email, input.email),
        isNull(organizationInvitations.acceptedAt),
        isNull(organizationInvitations.revokedAt),
      ),
    )
    .limit(1);
  const pending = pendingRows[0];

  if (pending) {
    if (pending.expiresAt.getTime() > Date.now()) {
      throw new ConflictError(
        'INVITATION_EXISTS',
        'Undangan untuk email tersebut masih aktif. Cabut undangan lama terlebih dahulu.',
      );
    }

    // Undangan kedaluwarsa tidak boleh menahan unique index undangan pending.
    await db
      .update(organizationInvitations)
      .set({ revokedAt: new Date() })
      .where(eq(organizationInvitations.id, pending.id));
  }

  const token = generateOpaqueToken();
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);

  const invitation = await db.transaction(async (tx) => {
    const rows = await tx
      .insert(organizationInvitations)
      .values({
        organizationId: access.organization.id,
        email: input.email,
        roleKey: input.roleKey,
        tokenHash: sha256Hex(token),
        tokenEncrypted: encryptToken(token),
        expiresAt,
        invitedBy: actor.id,
      })
      .returning();

    const created = rows[0];

    if (!created) {
      throw new Error('Gagal membuat undangan.');
    }

    await tx.insert(auditLogs).values(
      auditEntry({
        actorId: actor.id,
        organizationId: access.organization.id,
        entityType: 'organization_invitation',
        entityId: created.id,
        action: 'organization.invitation.create',
        afterData: { email: created.email, roleKey: created.roleKey },
        request,
      }),
    );

    return created;
  });

  const inviteUrl = `${env.APP_URL}/invitations/${token}`;
  const emailSent = await sendOrganizationInvitationEmail({
    to: input.email,
    organizationName: access.organization.name,
    inviterName: actor.name,
    roleKey: input.roleKey,
    roleName: role.name,
    inviteUrl,
    expiresAt,
  });

  if (targetUser) {
    await createNotification({
      userId: targetUser.id,
      type: 'organization.invitation.received',
      title: 'Undangan organisasi',
      message: `${actor.name} mengundang Anda bergabung dengan ${access.organization.name}.`,
      url: `/invitations/${token}`,
    });
  }

  return {
    invitation: toOrganizationInvitation({
      ...invitation,
      roleName: role.name,
      inviterName: actor.name,
      inviterEmail: actor.email,
    }),
    inviteUrl,
    emailSent,
  };
}

export async function listOrganizationInvitations(
  organizationId: string,
): Promise<OrganizationInvitation[]> {
  const rows = await db
    .select({
      id: organizationInvitations.id,
      email: organizationInvitations.email,
      roleKey: organizationInvitations.roleKey,
      roleName: roles.name,
      expiresAt: organizationInvitations.expiresAt,
      createdAt: organizationInvitations.createdAt,
      acceptedAt: organizationInvitations.acceptedAt,
      revokedAt: organizationInvitations.revokedAt,
      inviterName: users.name,
      inviterEmail: users.email,
    })
    .from(organizationInvitations)
    .leftJoin(users, eq(organizationInvitations.invitedBy, users.id))
    .innerJoin(roles, eq(roles.key, organizationInvitations.roleKey))
    .where(eq(organizationInvitations.organizationId, organizationId))
    .orderBy(desc(organizationInvitations.createdAt));

  return rows.map(toOrganizationInvitation);
}

export async function getOrganizationInvitationLink(
  access: OrganizationAccess,
  invitationId: string,
): Promise<{ inviteUrl: string }> {
  const rows = await db
    .select({
      id: organizationInvitations.id,
      tokenEncrypted: organizationInvitations.tokenEncrypted,
      expiresAt: organizationInvitations.expiresAt,
      acceptedAt: organizationInvitations.acceptedAt,
      revokedAt: organizationInvitations.revokedAt,
    })
    .from(organizationInvitations)
    .where(
      and(
        eq(organizationInvitations.id, invitationId),
        eq(organizationInvitations.organizationId, access.organization.id),
      ),
    )
    .limit(1);
  const invitation = rows[0];

  if (!invitation) {
    throw new NotFoundError('Undangan tidak ditemukan.');
  }
  if (invitation.acceptedAt) {
    throw new ConflictError('INVITATION_ACCEPTED', 'Undangan sudah diterima.');
  }
  if (invitation.revokedAt) {
    throw new ConflictError('INVITATION_REVOKED', 'Undangan sudah dicabut.');
  }
  if (invitation.expiresAt.getTime() <= Date.now()) {
    throw new ConflictError('INVITATION_EXPIRED', 'Undangan sudah kedaluwarsa.');
  }

  let token: string;

  if (invitation.tokenEncrypted) {
    token = decryptToken(invitation.tokenEncrypted);
  } else {
    // Undangan lama belum menyimpan token terenkripsi; terbitkan ulang tautan sekali.
    const nextToken = generateOpaqueToken();
    const updated = await db
      .update(organizationInvitations)
      .set({
        tokenHash: sha256Hex(nextToken),
        tokenEncrypted: encryptToken(nextToken),
      })
      .where(
        and(
          eq(organizationInvitations.id, invitation.id),
          isNull(organizationInvitations.tokenEncrypted),
        ),
      )
      .returning({ id: organizationInvitations.id });

    if (updated.length > 0) {
      token = nextToken;
    } else {
      const refreshed = await db
        .select({ tokenEncrypted: organizationInvitations.tokenEncrypted })
        .from(organizationInvitations)
        .where(eq(organizationInvitations.id, invitation.id))
        .limit(1);
      const currentToken = refreshed[0]?.tokenEncrypted;

      if (!currentToken) {
        throw new AppError(
          500,
          'INVITATION_LINK_UNAVAILABLE',
          'Tautan undangan tidak dapat diambil.',
        );
      }

      token = decryptToken(currentToken);
    }
  }

  return { inviteUrl: `${env.APP_URL}/invitations/${token}` };
}

export async function revokeOrganizationInvitation(
  actor: AuthUser,
  access: OrganizationAccess,
  invitationId: string,
  request?: Request,
): Promise<OrganizationInvitation> {
  ensureOrganizationActive(access.organization.status);

  const rows = await db
    .select({
      invitation: organizationInvitations,
      roleName: roles.name,
    })
    .from(organizationInvitations)
    .innerJoin(roles, eq(roles.key, organizationInvitations.roleKey))
    .where(
      and(
        eq(organizationInvitations.id, invitationId),
        eq(organizationInvitations.organizationId, access.organization.id),
      ),
    )
    .limit(1);
  const row = rows[0];
  const invitation = row?.invitation;

  if (!invitation) {
    throw new NotFoundError('Undangan tidak ditemukan.');
  }

  if (invitation.acceptedAt) {
    throw new ConflictError('INVITATION_ACCEPTED', 'Undangan sudah diterima.');
  }
  if (invitation.revokedAt) {
    throw new ConflictError('INVITATION_REVOKED', 'Undangan sudah dicabut.');
  }

  const updated = await db.transaction(async (tx) => {
    const updatedRows = await tx
      .update(organizationInvitations)
      .set({ revokedAt: new Date() })
      .where(eq(organizationInvitations.id, invitation.id))
      .returning();
    const revoked = updatedRows[0];

    if (!revoked) {
      throw new NotFoundError('Undangan tidak ditemukan.');
    }

    await tx.insert(auditLogs).values(
      auditEntry({
        actorId: actor.id,
        organizationId: access.organization.id,
        entityType: 'organization_invitation',
        entityId: revoked.id,
        action: 'organization.invitation.revoke',
        beforeData: { status: 'pending', email: revoked.email },
        afterData: { status: 'revoked', email: revoked.email },
        request,
      }),
    );

    return revoked;
  });

  return toOrganizationInvitation({
    ...updated,
    roleName: row?.roleName ?? systemRoleName(updated.roleKey),
    inviterName: actor.name,
    inviterEmail: actor.email,
  });
}

export async function acceptOrganizationInvitation(
  actor: AuthUser,
  token: string,
  request?: Request,
): Promise<OrganizationDetail> {
  const tokenHash = sha256Hex(token);
  const rows = await db
    .select({
      id: organizationInvitations.id,
      organizationId: organizationInvitations.organizationId,
      email: organizationInvitations.email,
      roleKey: organizationInvitations.roleKey,
      roleName: roles.name,
      expiresAt: organizationInvitations.expiresAt,
      acceptedAt: organizationInvitations.acceptedAt,
      revokedAt: organizationInvitations.revokedAt,
      invitedBy: organizationInvitations.invitedBy,
      organizationStatus: organizations.status,
      organizationName: organizations.name,
      organizationSlug: organizations.slug,
      organizationDescription: organizations.description,
      organizationLogoUrl: organizations.logoUrl,
      organizationContactEmail: organizations.contactEmail,
      organizationCreatedAt: organizations.createdAt,
      organizationUpdatedAt: organizations.updatedAt,
    })
    .from(organizationInvitations)
    .innerJoin(organizations, eq(organizationInvitations.organizationId, organizations.id))
    .innerJoin(roles, eq(roles.key, organizationInvitations.roleKey))
    .where(eq(organizationInvitations.tokenHash, tokenHash))
    .limit(1);

  const invitation = rows[0];

  if (!invitation) {
    throw new NotFoundError('Undangan tidak ditemukan atau tautan tidak valid.');
  }
  if (invitation.acceptedAt) {
    throw new ConflictError('INVITATION_ACCEPTED', 'Undangan sudah pernah diterima.');
  }
  if (invitation.revokedAt) {
    throw new ConflictError('INVITATION_REVOKED', 'Undangan sudah dicabut.');
  }
  if (invitation.expiresAt.getTime() <= Date.now()) {
    throw new ConflictError('INVITATION_EXPIRED', 'Undangan sudah kedaluwarsa.');
  }
  if (invitation.email.toLowerCase() !== actor.email.toLowerCase()) {
    throw new ForbiddenError('Undangan ini ditujukan untuk email lain.');
  }
  ensureOrganizationActive(invitation.organizationStatus);

  const role = await resolveAssignableRole(invitation.organizationId, invitation.roleKey);

  if (!role) {
    throw new ConflictError('INVALID_ROLE', 'Role undangan tidak valid.');
  }

  const existingRows = await db
    .select()
    .from(organizationMembers)
    .where(
      and(
        eq(organizationMembers.organizationId, invitation.organizationId),
        eq(organizationMembers.userId, actor.id),
      ),
    )
    .limit(1);
  const existing = existingRows[0];

  if (existing?.status === 'active') {
    throw new ConflictError('ALREADY_MEMBER', 'Anda sudah menjadi anggota organisasi ini.');
  }

  await db.transaction(async (tx) => {
    if (existing) {
      await tx
        .update(organizationMembers)
        .set({
          roleKey: invitation.roleKey,
          status: 'active',
          joinedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(organizationMembers.id, existing.id));
    } else {
      await tx.insert(organizationMembers).values({
        organizationId: invitation.organizationId,
        userId: actor.id,
        roleKey: invitation.roleKey,
        status: 'active',
      });
    }

    await tx
      .update(organizationInvitations)
      .set({ acceptedAt: new Date() })
      .where(eq(organizationInvitations.id, invitation.id));

    await tx.insert(auditLogs).values(
      auditEntry({
        actorId: actor.id,
        organizationId: invitation.organizationId,
        entityType: 'organization_invitation',
        entityId: invitation.id,
        action: 'organization.invitation.accept',
        beforeData: { status: 'pending' },
        afterData: { status: 'accepted', email: invitation.email },
        request,
      }),
    );
  });

  if (invitation.invitedBy && invitation.invitedBy !== actor.id) {
    await createNotification({
      userId: invitation.invitedBy,
      type: 'organization.invitation.accepted',
      title: 'Undangan diterima',
      message: `${actor.name} menerima undangan bergabung dengan ${invitation.organizationName}.`,
      url: `/app/organizations/${invitation.organizationId}`,
    });
  }

  return getOrganizationDetail(actor.id, invitation.organizationId);
}

export async function updateOrganizationMemberRole(
  actor: AuthUser,
  access: OrganizationAccess,
  memberId: string,
  input: UpdateMemberRoleRequest,
  request?: Request,
): Promise<OrganizationMember> {
  ensureOrganizationActive(access.organization.status);

  const rows = await db
    .select({
      id: organizationMembers.id,
      userId: organizationMembers.userId,
      name: users.name,
      email: users.email,
      roleKey: organizationMembers.roleKey,
      status: organizationMembers.status,
      joinedAt: organizationMembers.joinedAt,
    })
    .from(organizationMembers)
    .innerJoin(users, eq(organizationMembers.userId, users.id))
    .where(
      and(
        eq(organizationMembers.id, memberId),
        eq(organizationMembers.organizationId, access.organization.id),
      ),
    )
    .limit(1);
  const member = rows[0];

  if (!member) {
    throw new NotFoundError('Anggota tidak ditemukan.');
  }
  if (member.roleKey === ROLE_KEYS.ORG_OWNER) {
    throw new ConflictError(
      'OWNER_ROLE_PROTECTED',
      'Role owner tidak dapat diubah. Gunakan transfer owner.',
    );
  }
  const role = await resolveAssignableRole(access.organization.id, input.roleKey);

  if (!role) {
    throw new ConflictError('INVALID_ROLE', 'Role tersebut tidak valid untuk anggota organisasi.');
  }

  const updated = await db.transaction(async (tx) => {
    const updatedRows = await tx
      .update(organizationMembers)
      .set({ roleKey: input.roleKey, updatedAt: new Date() })
      .where(eq(organizationMembers.id, member.id))
      .returning();
    const updatedMember = updatedRows[0];

    if (!updatedMember) {
      throw new NotFoundError('Anggota tidak ditemukan.');
    }

    await tx.insert(auditLogs).values(
      auditEntry({
        actorId: actor.id,
        organizationId: access.organization.id,
        entityType: 'organization_member',
        entityId: updatedMember.id,
        action: 'organization.member.update_role',
        beforeData: { roleKey: member.roleKey },
        afterData: { roleKey: updatedMember.roleKey, roleName: role.name },
        request,
      }),
    );

    return updatedMember;
  });

  return {
    ...toOrganizationMember({ ...member, roleName: role.name }),
    roleKey: updated.roleKey,
    status: updated.status,
  };
}

export async function removeOrganizationMember(
  actor: AuthUser,
  access: OrganizationAccess,
  memberId: string,
  request?: Request,
): Promise<void> {
  ensureOrganizationActive(access.organization.status);

  const rows = await db
    .select()
    .from(organizationMembers)
    .where(
      and(
        eq(organizationMembers.id, memberId),
        eq(organizationMembers.organizationId, access.organization.id),
      ),
    )
    .limit(1);
  const member = rows[0];

  if (!member) {
    throw new NotFoundError('Anggota tidak ditemukan.');
  }
  if (member.roleKey === ROLE_KEYS.ORG_OWNER) {
    throw new ConflictError(
      'OWNER_ROLE_PROTECTED',
      'Owner tidak dapat dihapus. Transfer owner terlebih dahulu.',
    );
  }

  await db.transaction(async (tx) => {
    await tx
      .update(organizationMembers)
      .set({ status: 'removed', updatedAt: new Date() })
      .where(eq(organizationMembers.id, member.id));

    await tx.insert(auditLogs).values(
      auditEntry({
        actorId: actor.id,
        organizationId: access.organization.id,
        entityType: 'organization_member',
        entityId: member.id,
        action: 'organization.member.remove',
        beforeData: { status: member.status, roleKey: member.roleKey },
        afterData: { status: 'removed' },
        request,
      }),
    );
  });
}

export async function transferOrganizationOwner(
  actor: AuthUser,
  access: OrganizationAccess,
  input: TransferOwnerRequest,
  request?: Request,
): Promise<OrganizationDetail> {
  ensureOrganizationActive(access.organization.status);

  const actorRows = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, actor.id))
    .limit(1);
  const actorUser = actorRows[0];

  if (!actorUser || !(await verifyPassword(actorUser.passwordHash, input.password))) {
    throw new ForbiddenError('Password konfirmasi salah.');
  }

  const targetRows = await db
    .select()
    .from(organizationMembers)
    .where(
      and(
        eq(organizationMembers.id, input.memberId),
        eq(organizationMembers.organizationId, access.organization.id),
      ),
    )
    .limit(1);
  const target = targetRows[0];

  if (!target) {
    throw new NotFoundError('Anggota tujuan tidak ditemukan.');
  }
  if (target.userId === actor.id) {
    throw new ConflictError('ALREADY_OWNER', 'Anda sudah menjadi owner organisasi ini.');
  }
  if (target.status !== 'active') {
    throw new ConflictError('INACTIVE_MEMBER', 'Anggota tujuan harus berstatus aktif.');
  }

  await db.transaction(async (tx) => {
    await tx
      .update(organizationMembers)
      .set({ roleKey: ROLE_KEYS.ORG_MANAGER, updatedAt: new Date() })
      .where(eq(organizationMembers.id, access.membership.id));

    await tx
      .update(organizationMembers)
      .set({ roleKey: ROLE_KEYS.ORG_OWNER, updatedAt: new Date() })
      .where(eq(organizationMembers.id, target.id));

    await tx.insert(auditLogs).values(
      auditEntry({
        actorId: actor.id,
        organizationId: access.organization.id,
        entityType: 'organization',
        entityId: access.organization.id,
        action: 'organization.transfer_owner',
        beforeData: { ownerMemberId: access.membership.id },
        afterData: { ownerMemberId: target.id },
        request,
      }),
    );
  });

  return getOrganizationDetail(actor.id, access.organization.id);
}
