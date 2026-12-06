import { hash } from '@node-rs/argon2';
import { eq, inArray } from 'drizzle-orm';
import {
  PERMISSION_DESCRIPTIONS,
  PERMISSION_KEYS,
  ROLE_DEFINITIONS,
  type PermissionKey,
} from '@event-platform/shared';
import { env } from '../config/env';
import { db, pool } from './client';
import { eventCategories, permissions, rolePermissions, roles, users } from './schema';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function main() {
  const permissionKeys = Object.values(PERMISSION_KEYS) as PermissionKey[];

  await db
    .insert(permissions)
    .values(
      permissionKeys.map((key) => ({
        key,
        description: PERMISSION_DESCRIPTIONS[key],
      })),
    )
    .onConflictDoNothing();

  await db
    .insert(roles)
    .values(
      ROLE_DEFINITIONS.map((role) => ({
        scope: role.scope,
        key: role.key,
        name: role.name,
        isSystem: true,
      })),
    )
    .onConflictDoNothing();

  const roleRows = await db.select().from(roles);
  const roleByKey = new Map(roleRows.map((role) => [role.key, role]));
  const systemRoleIds = roleRows.filter((role) => role.isSystem).map((role) => role.id);

  const rolePermissionValues = ROLE_DEFINITIONS.flatMap((role) => {
    const roleRow = roleByKey.get(role.key);

    if (!roleRow) {
      return [];
    }

    return role.permissions.map((permissionKey) => ({
      roleId: roleRow.id,
      permissionKey,
    }));
  });

  if (rolePermissionValues.length > 0) {
    await db.transaction(async (tx) => {
      await tx.delete(rolePermissions).where(inArray(rolePermissions.roleId, systemRoleIds));
      await tx.insert(rolePermissions).values(rolePermissionValues);
    });
  }

  const categories = ['Seminar', 'Workshop', 'Konferensi', 'Pelatihan', 'Komunitas', 'Webinar'];

  await db
    .insert(eventCategories)
    .values(categories.map((name) => ({ name, slug: slugify(name) })))
    .onConflictDoNothing();

  if (env.SUPER_ADMIN_EMAIL && env.SUPER_ADMIN_PASSWORD) {
    const existingRows = await db
      .select()
      .from(users)
      .where(eq(users.email, env.SUPER_ADMIN_EMAIL))
      .limit(1);
    const existing = existingRows[0];

    if (!existing) {
      const passwordHash = await hash(env.SUPER_ADMIN_PASSWORD, {
        // Default algorithm @node-rs/argon2 adalah Argon2id.
        memoryCost: 19_456,
        timeCost: 2,
        parallelism: 1,
      });

      await db.insert(users).values({
        name: env.SUPER_ADMIN_NAME,
        email: env.SUPER_ADMIN_EMAIL,
        passwordHash,
        status: 'approved',
        isSuperAdmin: true,
        emailVerifiedAt: new Date(),
        approvedAt: new Date(),
      });

      console.log(`Super admin created: ${env.SUPER_ADMIN_EMAIL}`);
    } else if (!existing.isSuperAdmin || existing.status !== 'approved') {
      await db
        .update(users)
        .set({
          isSuperAdmin: true,
          status: 'approved',
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id));

      console.log(`Super admin updated: ${env.SUPER_ADMIN_EMAIL}`);
    }
  } else {
    console.log('SUPER_ADMIN_EMAIL/SUPER_ADMIN_PASSWORD not set; skipping super admin bootstrap.');
  }

  console.log(
    `Seed complete: ${permissionKeys.length} permissions, ${ROLE_DEFINITIONS.length} roles, ${categories.length} categories.`,
  );
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
