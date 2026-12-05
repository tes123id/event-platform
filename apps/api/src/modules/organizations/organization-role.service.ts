import { randomUUID } from 'node:crypto';
import { ROLE_DEFINITIONS } from '@event-platform/shared';
import type {
  AuthUser,
  CreateCustomRoleRequest,
  CustomRole,
  PermissionKey,
  UpdateCustomRoleRequest,
} from '@event-platform/shared';
import { and, asc, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '../../db/client';
import {
  auditLogs,
  organizationInvitations,
  organizationMembers,
  rolePermissions,
  roles,
} from '../../db/schema';
import { ConflictError, NotFoundError } from '../../lib/app-error';
import {
  auditEntry,
  ensureOrganizationActive,
  type OrganizationAccess,
} from './organization.service';

function slugifyRoleKey(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
}

function generateRoleKey(name: string): string {
  const base = slugifyRoleKey(name) || 'role';
  const suffix = randomUUID().replaceAll('-', '').slice(0, 8);

  return `custom_${base}_${suffix}`;
}

function toCustomRole(row: {
  id: string;
  key: string;
  name: string;
  isSystem: boolean;
  permissions: string[];
}): CustomRole {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    isSystem: row.isSystem,
    permissions: [...new Set(row.permissions)].sort(),
  };
}

async function getRolePermissions(roleId: string): Promise<PermissionKey[]> {
  const rows = await db
    .select({ permissionKey: rolePermissions.permissionKey })
    .from(rolePermissions)
    .where(eq(rolePermissions.roleId, roleId));

  return rows.map((row) => row.permissionKey as PermissionKey);
}

async function assertRoleNameAvailable(
  organizationId: string,
  name: string,
  excludeRoleId?: string,
): Promise<void> {
  if (ROLE_DEFINITIONS.some((role) => role.name.toLowerCase() === name.toLowerCase())) {
    throw new ConflictError(
      'ROLE_NAME_EXISTS',
      'Nama role tersebut sudah dipakai role sistem. Gunakan nama lain.',
    );
  }

  const conditions = [
    eq(roles.organizationId, organizationId),
    eq(roles.isSystem, false),
    sql`lower(${roles.name}) = lower(${name})`,
  ];

  if (excludeRoleId) {
    conditions.push(ne(roles.id, excludeRoleId));
  }

  const rows = await db
    .select({ id: roles.id })
    .from(roles)
    .where(and(...conditions))
    .limit(1);

  if (rows[0]) {
    throw new ConflictError('ROLE_NAME_EXISTS', 'Nama role sudah digunakan di organisasi ini.');
  }
}

export async function listOrganizationRoles(organizationId: string): Promise<CustomRole[]> {
  const rows = await db
    .select({
      id: roles.id,
      key: roles.key,
      name: roles.name,
      isSystem: roles.isSystem,
      permissionKey: rolePermissions.permissionKey,
    })
    .from(roles)
    .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
    .where(and(eq(roles.organizationId, organizationId), eq(roles.isSystem, false)))
    .orderBy(asc(roles.name));

  const roleMap = new Map<string, CustomRole>();

  for (const row of rows) {
    const current = roleMap.get(row.id) ?? {
      id: row.id,
      key: row.key,
      name: row.name,
      isSystem: row.isSystem,
      permissions: [],
    };

    if (row.permissionKey) {
      current.permissions.push(row.permissionKey);
    }

    roleMap.set(row.id, current);
  }

  return [...roleMap.values()].map(toCustomRole);
}

export async function createOrganizationRole(
  actor: AuthUser,
  access: OrganizationAccess,
  input: CreateCustomRoleRequest,
  request?: Request,
): Promise<CustomRole> {
  ensureOrganizationActive(access.organization.status);
  await assertRoleNameAvailable(access.organization.id, input.name);

  const key = generateRoleKey(input.name);

  const created = await db.transaction(async (tx) => {
    const roleRows = await tx
      .insert(roles)
      .values({
        organizationId: access.organization.id,
        scope: 'organization',
        key,
        name: input.name,
        isSystem: false,
      })
      .returning();
    const role = roleRows[0];

    if (!role) {
      throw new Error('Gagal membuat role.');
    }

    await tx.insert(rolePermissions).values(
      input.permissions.map((permissionKey) => ({
        roleId: role.id,
        permissionKey,
      })),
    );

    await tx.insert(auditLogs).values(
      auditEntry({
        actorId: actor.id,
        organizationId: access.organization.id,
        entityType: 'role',
        entityId: role.id,
        action: 'organization.role.create',
        afterData: {
          key: role.key,
          name: role.name,
          permissions: input.permissions,
        },
        request,
      }),
    );

    return role;
  });

  return toCustomRole({
    ...created,
    permissions: input.permissions,
  });
}

export async function updateOrganizationRole(
  actor: AuthUser,
  access: OrganizationAccess,
  roleId: string,
  input: UpdateCustomRoleRequest,
  request?: Request,
): Promise<CustomRole> {
  ensureOrganizationActive(access.organization.status);

  const rows = await db
    .select()
    .from(roles)
    .where(
      and(
        eq(roles.id, roleId),
        eq(roles.organizationId, access.organization.id),
        eq(roles.isSystem, false),
      ),
    )
    .limit(1);
  const role = rows[0];

  if (!role) {
    throw new NotFoundError('Role tidak ditemukan.');
  }

  if (input.name !== undefined) {
    await assertRoleNameAvailable(access.organization.id, input.name, role.id);
  }

  const previousPermissions = await getRolePermissions(role.id);
  const nextName = input.name ?? role.name;
  const nextPermissions = input.permissions ?? previousPermissions;

  const updated = await db.transaction(async (tx) => {
    const updatedRows = await tx
      .update(roles)
      .set({ name: nextName })
      .where(eq(roles.id, role.id))
      .returning();
    const updatedRole = updatedRows[0];

    if (!updatedRole) {
      throw new NotFoundError('Role tidak ditemukan.');
    }

    if (input.permissions !== undefined) {
      await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, role.id));
      await tx.insert(rolePermissions).values(
        input.permissions.map((permissionKey) => ({
          roleId: role.id,
          permissionKey,
        })),
      );
    }

    await tx.insert(auditLogs).values(
      auditEntry({
        actorId: actor.id,
        organizationId: access.organization.id,
        entityType: 'role',
        entityId: role.id,
        action: 'organization.role.update',
        beforeData: {
          name: role.name,
          permissions: previousPermissions,
        },
        afterData: {
          name: updatedRole.name,
          permissions: nextPermissions,
        },
        request,
      }),
    );

    return updatedRole;
  });

  return toCustomRole({
    ...updated,
    permissions: nextPermissions,
  });
}

export async function deleteOrganizationRole(
  actor: AuthUser,
  access: OrganizationAccess,
  roleId: string,
  request?: Request,
): Promise<void> {
  ensureOrganizationActive(access.organization.status);

  const rows = await db
    .select()
    .from(roles)
    .where(
      and(
        eq(roles.id, roleId),
        eq(roles.organizationId, access.organization.id),
        eq(roles.isSystem, false),
      ),
    )
    .limit(1);
  const role = rows[0];

  if (!role) {
    throw new NotFoundError('Role tidak ditemukan.');
  }

  const memberRows = await db
    .select({ id: organizationMembers.id, status: organizationMembers.status })
    .from(organizationMembers)
    .where(
      and(
        eq(organizationMembers.organizationId, access.organization.id),
        eq(organizationMembers.roleKey, role.key),
      ),
    );

  if (memberRows.some((member) => member.status !== 'removed')) {
    throw new ConflictError(
      'ROLE_IN_USE',
      'Role masih digunakan anggota aktif. Ubah role anggota terlebih dahulu.',
    );
  }

  const pendingInvitations = await db
    .select({ id: organizationInvitations.id })
    .from(organizationInvitations)
    .where(
      and(
        eq(organizationInvitations.organizationId, access.organization.id),
        eq(organizationInvitations.roleKey, role.key),
        isNull(organizationInvitations.acceptedAt),
        isNull(organizationInvitations.revokedAt),
        gt(organizationInvitations.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (pendingInvitations[0]) {
    throw new ConflictError(
      'ROLE_IN_USE',
      'Role masih dipakai undangan yang belum diterima. Cabut undangan terlebih dahulu.',
    );
  }

  await db.transaction(async (tx) => {
    // Riwayat anggota dan undangan tetap disimpan, tetapi role_key harus dilepas
    // agar foreign key tidak menahan penghapusan role kustom.
    await tx
      .update(organizationMembers)
      .set({ roleKey: 'event_staff', updatedAt: new Date() })
      .where(
        and(
          eq(organizationMembers.organizationId, access.organization.id),
          eq(organizationMembers.roleKey, role.key),
        ),
      );

    await tx
      .update(organizationInvitations)
      .set({ roleKey: 'event_staff' })
      .where(
        and(
          eq(organizationInvitations.organizationId, access.organization.id),
          eq(organizationInvitations.roleKey, role.key),
        ),
      );

    await tx.delete(roles).where(eq(roles.id, role.id));

    await tx.insert(auditLogs).values(
      auditEntry({
        actorId: actor.id,
        organizationId: access.organization.id,
        entityType: 'role',
        entityId: role.id,
        action: 'organization.role.delete',
        beforeData: { key: role.key, name: role.name },
        afterData: { deleted: true },
        request,
      }),
    );
  });
}
