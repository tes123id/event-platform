import { and, count, desc, eq, isNull, sql } from 'drizzle-orm';
import type { AdminDashboardData, AdminDashboardQuery, AuthUser } from '@event-platform/shared';
import type { Request } from 'express';
import { db } from '../../db/client';
import {
  attendances,
  auditLogs,
  authSessions,
  eventCategories,
  events,
  organizationMembers,
  organizations,
  registrations,
  users,
} from '../../db/schema';
import { isEnvSuperAdminEmail } from '../../config/env';
import { ConflictError, ForbiddenError, NotFoundError } from '../../lib/app-error';
import { toAuthUser } from '../auth/auth.service';
import { parseReportRange } from '../reports/report.utils';
import { listAdminAuditLogs } from './audit.service';
import type { AdminUsersQuery } from './admin.schemas';

type UserRow = typeof users.$inferSelect;
export type ModerationAction = 'approve' | 'reject' | 'suspend' | 'reactivate';

const allowedFromStatus: Record<ModerationAction, readonly UserRow['status'][]> = {
  approve: ['pending', 'rejected'],
  reject: ['pending'],
  suspend: ['approved'],
  reactivate: ['suspended'],
};

const actionLabels: Record<ModerationAction, string> = {
  approve: 'Disetujui',
  reject: 'Ditolak',
  suspend: 'Disuspend',
  reactivate: 'Diaktifkan kembali',
};

function toAdminUser(user: UserRow): AuthUser {
  return toAuthUser(user);
}

export async function listAdminUsers(query: AdminUsersQuery) {
  const conditions = [];

  if (query.status) {
    conditions.push(eq(users.status, query.status));
  }

  if (query.search) {
    const pattern = `%${query.search}%`;
    conditions.push(sql`(${users.name} ILIKE ${pattern} OR ${users.email}::text ILIKE ${pattern})`);
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (query.page - 1) * query.limit;

  const [rows, totalRows] = await Promise.all([
    db
      .select()
      .from(users)
      .where(where)
      .orderBy(desc(users.createdAt))
      .limit(query.limit)
      .offset(offset),
    db.select({ count: count() }).from(users).where(where),
  ]);

  const total = Number(totalRows[0]?.count ?? 0);

  return {
    items: rows.map(toAdminUser),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getAdminUser(
  id: string,
): Promise<AuthUser & { ownedOrganizationsCount: number; ownedActiveEventsCount: number }> {
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  const user = rows[0];

  if (!user) {
    throw new NotFoundError('Pengguna tidak ditemukan.');
  }

  const owned = await db
    .select({ id: organizationMembers.organizationId })
    .from(organizationMembers)
    .innerJoin(organizations, eq(organizations.id, organizationMembers.organizationId))
    .where(
      and(
        eq(organizationMembers.userId, user.id),
        eq(organizationMembers.roleKey, 'org_owner'),
        eq(organizationMembers.status, 'active'),
        sql`${organizations.status} != 'archived'`,
      ),
    );

  const activeEvents = await db
    .select({ count: count() })
    .from(events)
    .innerJoin(organizations, eq(organizations.id, events.organizationId))
    .innerJoin(
      organizationMembers,
      and(
        eq(organizationMembers.organizationId, organizations.id),
        eq(organizationMembers.userId, user.id),
        eq(organizationMembers.roleKey, 'org_owner'),
        eq(organizationMembers.status, 'active'),
      ),
    )
    .where(sql`${events.status} in ('draft','published','ongoing')`);

  return {
    ...toAdminUser(user),
    ownedOrganizationsCount: owned.length,
    ownedActiveEventsCount: Number(activeEvents[0]?.count ?? 0),
  };
}

export async function moderateUser(
  actorId: string,
  targetId: string,
  action: ModerationAction,
  reason: string | undefined,
  request: Request,
): Promise<AuthUser> {
  const targetRows = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
  const target = targetRows[0];

  if (!target) {
    throw new NotFoundError('Pengguna tidak ditemukan.');
  }

  if (target.isSuperAdmin) {
    throw new ConflictError(
      'SUPER_ADMIN_PROTECTED',
      'Akun super admin tidak dapat dimoderasi melalui endpoint ini.',
    );
  }

  if (target.id === actorId && action === 'suspend') {
    throw new ConflictError('SELF_MODERATION', 'Anda tidak dapat menangguhkan akun sendiri.');
  }

  if (!allowedFromStatus[action].includes(target.status)) {
    throw new ConflictError(
      'INVALID_STATUS_TRANSITION',
      `Aksi ${actionLabels[action].toLowerCase()} tidak diizinkan untuk status ${target.status}.`,
    );
  }

  const now = new Date();
  const update: Partial<typeof users.$inferInsert> = {
    updatedAt: now,
  };

  switch (action) {
    case 'approve':
      update.status = 'approved';
      update.approvedAt = now;
      update.approvedBy = actorId;
      update.rejectionReason = null;
      update.suspensionReason = null;
      break;
    case 'reject':
      update.status = 'rejected';
      update.rejectionReason = reason ?? null;
      update.approvedAt = null;
      update.approvedBy = null;
      break;
    case 'suspend':
      update.status = 'suspended';
      update.suspensionReason = reason ?? null;
      break;
    case 'reactivate':
      update.status = 'approved';
      update.approvedAt = now;
      update.approvedBy = actorId;
      update.rejectionReason = null;
      update.suspensionReason = null;
      break;
  }

  let updatedUser: UserRow | undefined;

  await db.transaction(async (tx) => {
    const updatedRows = await tx
      .update(users)
      .set(update)
      .where(eq(users.id, target.id))
      .returning();

    updatedUser = updatedRows[0];

    if (action === 'reject' || action === 'suspend') {
      await tx
        .update(authSessions)
        .set({ revokedAt: now })
        .where(and(eq(authSessions.userId, target.id), isNull(authSessions.revokedAt)));
    }

    await tx.insert(auditLogs).values({
      actorId,
      organizationId: null,
      entityType: 'user',
      entityId: target.id,
      action: `user.${action}`,
      beforeData: { status: target.status },
      afterData: { status: update.status ?? target.status, reason: reason ?? null },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });

  if (!updatedUser) {
    throw new NotFoundError('Pengguna tidak ditemukan.');
  }

  return toAdminUser(updatedUser);
}

export async function grantAdminAccess(
  actorId: string,
  targetId: string,
  request: Request,
): Promise<AuthUser> {
  const targetRows = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
  const target = targetRows[0];

  if (!target) {
    throw new NotFoundError('Pengguna tidak ditemukan.');
  }

  if (target.isSuperAdmin) {
    throw new ConflictError('ALREADY_SUPER_ADMIN', 'Pengguna sudah memiliki akses admin.');
  }

  if (target.status !== 'approved') {
    throw new ConflictError(
      'USER_NOT_APPROVED',
      'Hanya pengguna dengan status approved yang dapat diberikan akses admin.',
    );
  }

  let updatedUser: UserRow | undefined;

  await db.transaction(async (tx) => {
    const updatedRows = await tx
      .update(users)
      .set({ isSuperAdmin: true, updatedAt: new Date() })
      .where(and(eq(users.id, target.id), eq(users.isSuperAdmin, false)))
      .returning();

    updatedUser = updatedRows[0];

    if (!updatedUser) {
      throw new ConflictError('ALREADY_SUPER_ADMIN', 'Pengguna sudah memiliki akses admin.');
    }

    await tx.insert(auditLogs).values({
      actorId,
      organizationId: null,
      entityType: 'user',
      entityId: target.id,
      action: 'user.admin_access.grant',
      beforeData: { isSuperAdmin: false },
      afterData: { isSuperAdmin: true },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });

  if (!updatedUser) {
    throw new NotFoundError('Pengguna tidak ditemukan.');
  }

  return toAdminUser(updatedUser);
}

export async function revokeAdminAccess(
  actor: AuthUser,
  targetId: string,
  request: Request,
): Promise<AuthUser> {
  if (!actor.isSuperAdmin || !isEnvSuperAdminEmail(actor.email)) {
    throw new ForbiddenError(
      'Hanya Super Admin yang terdaftar di environment yang dapat mencabut akses admin.',
    );
  }

  const targetRows = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
  const target = targetRows[0];

  if (!target) {
    throw new NotFoundError('Pengguna tidak ditemukan.');
  }

  if (!target.isSuperAdmin) {
    throw new ConflictError('NOT_SUPER_ADMIN', 'Pengguna tidak memiliki akses admin.');
  }

  if (target.id === actor.id) {
    throw new ConflictError(
      'CANNOT_REVOKE_SELF',
      'Anda tidak dapat mencabut akses admin akun sendiri.',
    );
  }

  let updatedUser: UserRow | undefined;

  await db.transaction(async (tx) => {
    const updatedRows = await tx
      .update(users)
      .set({ isSuperAdmin: false, updatedAt: new Date() })
      .where(and(eq(users.id, target.id), eq(users.isSuperAdmin, true)))
      .returning();

    updatedUser = updatedRows[0];

    if (!updatedUser) {
      throw new ConflictError('NOT_SUPER_ADMIN', 'Pengguna tidak memiliki akses admin.');
    }

    await tx.insert(auditLogs).values({
      actorId: actor.id,
      organizationId: null,
      entityType: 'user',
      entityId: target.id,
      action: 'user.admin_access.revoke',
      beforeData: { isSuperAdmin: true },
      afterData: { isSuperAdmin: false },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });

  if (!updatedUser) {
    throw new NotFoundError('Pengguna tidak ditemukan.');
  }

  return toAdminUser(updatedUser);
}

export interface OrganizationPermissionInput {
  canCreateOrganization: boolean;
  // null = unlimited. undefined = keep default on grant (1 org, 5 active events).
  maxOrganizations?: number | null;
  maxActiveEvents?: number | null;
}

export async function updateUserOrganizationPermission(
  actorId: string,
  targetId: string,
  input: OrganizationPermissionInput,
  request: Request,
): Promise<AuthUser> {
  const targetRows = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
  const target = targetRows[0];

  if (!target) {
    throw new NotFoundError('Pengguna tidak ditemukan.');
  }

  if (target.isSuperAdmin) {
    throw new ConflictError(
      'SUPER_ADMIN_PROTECTED',
      'Super admin selalu memiliki izin membuat organisasi.',
    );
  }

  const nextCanCreate = input.canCreateOrganization;
  const nextMaxOrganizations = nextCanCreate
    ? input.maxOrganizations === undefined
      ? (target.maxOrganizations ?? 1)
      : input.maxOrganizations
    : null;
  const nextMaxActiveEvents = nextCanCreate
    ? input.maxActiveEvents === undefined
      ? (target.maxActiveEvents ?? 5)
      : input.maxActiveEvents
    : null;

  const unchanged =
    target.canCreateOrganization === nextCanCreate &&
    target.maxOrganizations === nextMaxOrganizations &&
    target.maxActiveEvents === nextMaxActiveEvents;

  if (unchanged) {
    return toAdminUser(target);
  }

  // When lowering org limit, make sure existing owned org count still fits.
  if (nextCanCreate && nextMaxOrganizations !== null) {
    const owned = await db
      .select({ id: organizationMembers.organizationId })
      .from(organizationMembers)
      .innerJoin(organizations, eq(organizations.id, organizationMembers.organizationId))
      .where(
        and(
          eq(organizationMembers.userId, target.id),
          eq(organizationMembers.roleKey, 'org_owner'),
          eq(organizationMembers.status, 'active'),
          sql`${organizations.status} != 'archived'`,
        ),
      );
    if (owned.length > nextMaxOrganizations) {
      throw new ConflictError(
        'ORG_LIMIT_BELOW_CURRENT',
        `Pengguna sudah memiliki ${owned.length} organisasi. Batas tidak boleh lebih kecil dari jumlah organisasi yang sudah dimiliki.`,
      );
    }
  }

  let updatedUser: UserRow | undefined;

  await db.transaction(async (tx) => {
    const updatedRows = await tx
      .update(users)
      .set({
        canCreateOrganization: nextCanCreate,
        maxOrganizations: nextMaxOrganizations,
        maxActiveEvents: nextMaxActiveEvents,
        updatedAt: new Date(),
      })
      .where(eq(users.id, target.id))
      .returning();

    updatedUser = updatedRows[0];

    await tx.insert(auditLogs).values({
      actorId,
      organizationId: null,
      entityType: 'user',
      entityId: target.id,
      action: 'user.organization_permission.update',
      beforeData: {
        canCreateOrganization: target.canCreateOrganization,
        maxOrganizations: target.maxOrganizations,
        maxActiveEvents: target.maxActiveEvents,
      },
      afterData: {
        canCreateOrganization: nextCanCreate,
        maxOrganizations: nextMaxOrganizations,
        maxActiveEvents: nextMaxActiveEvents,
      },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });
  });

  if (!updatedUser) {
    throw new NotFoundError('Pengguna tidak ditemukan.');
  }

  return toAdminUser(updatedUser);
}

function utcDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function enumerateDates(start: Date, endExclusive: Date): string[] {
  const dates: string[] = [];
  const cursor = new Date(start.getTime());

  while (cursor < endExclusive) {
    dates.push(utcDate(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return dates;
}

export async function getAdminDashboard(
  query: AdminDashboardQuery = {},
): Promise<AdminDashboardData> {
  const parsed = parseReportRange(query);
  const now = new Date();
  const defaultStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  defaultStart.setUTCDate(defaultStart.getUTCDate() - 29);
  const defaultEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  defaultEnd.setUTCDate(defaultEnd.getUTCDate() + 1);
  const growthStart = parsed.start ?? defaultStart;
  const growthEnd = parsed.endExclusive ?? defaultEnd;

  const [
    userCounts,
    organizationCounts,
    eventCounts,
    registrationCounts,
    attendanceSummary,
    categoryCount,
    userGrowth,
    organizationGrowth,
    eventGrowth,
    registrationGrowth,
    recentAudit,
  ] = await Promise.all([
    db.select({ status: users.status, count: count() }).from(users).groupBy(users.status),
    db
      .select({ status: organizations.status, count: count() })
      .from(organizations)
      .groupBy(organizations.status),
    db.select({ status: events.status, count: count() }).from(events).groupBy(events.status),
    db
      .select({ status: registrations.status, count: count() })
      .from(registrations)
      .groupBy(registrations.status),
    db
      .select({
        total: count(),
        uniqueAttendees: sql<number>`count(distinct ${attendances.registrationId})`,
      })
      .from(attendances)
      .where(isNull(attendances.revokedAt)),
    db.select({ count: count() }).from(eventCategories),
    db
      .select({
        date: sql<string>`to_char(${users.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
        count: count(),
      })
      .from(users)
      .where(and(sql`${users.createdAt} >= ${growthStart}`, sql`${users.createdAt} < ${growthEnd}`))
      .groupBy(sql`to_char(${users.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`),
    db
      .select({
        date: sql<string>`to_char(${organizations.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
        count: count(),
      })
      .from(organizations)
      .where(
        and(
          sql`${organizations.createdAt} >= ${growthStart}`,
          sql`${organizations.createdAt} < ${growthEnd}`,
        ),
      )
      .groupBy(sql`to_char(${organizations.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`),
    db
      .select({
        date: sql<string>`to_char(${events.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
        count: count(),
      })
      .from(events)
      .where(
        and(sql`${events.createdAt} >= ${growthStart}`, sql`${events.createdAt} < ${growthEnd}`),
      )
      .groupBy(sql`to_char(${events.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`),
    db
      .select({
        date: sql<string>`to_char(${registrations.registeredAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
        count: count(),
      })
      .from(registrations)
      .where(
        and(
          sql`${registrations.registeredAt} >= ${growthStart}`,
          sql`${registrations.registeredAt} < ${growthEnd}`,
        ),
      )
      .groupBy(sql`to_char(${registrations.registeredAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`),
    listAdminAuditLogs({
      page: 1,
      limit: 8,
      dateFrom: query.dateFrom,
      dateTo: query.dateTo,
    }),
  ]);

  const userByStatus = Object.fromEntries(
    userCounts.map((row) => [row.status, Number(row.count)]),
  ) as Record<string, number>;
  const organizationByStatus = Object.fromEntries(
    organizationCounts.map((row) => [row.status, Number(row.count)]),
  ) as Record<string, number>;
  const eventByStatus = Object.fromEntries(
    eventCounts.map((row) => [row.status, Number(row.count)]),
  ) as Record<string, number>;
  const registrationByStatus = Object.fromEntries(
    registrationCounts.map((row) => [row.status, Number(row.count)]),
  ) as Record<string, number>;

  const userGrowthMap = new Map(userGrowth.map((row) => [row.date, Number(row.count)]));
  const organizationGrowthMap = new Map(
    organizationGrowth.map((row) => [row.date, Number(row.count)]),
  );
  const eventGrowthMap = new Map(eventGrowth.map((row) => [row.date, Number(row.count)]));
  const registrationGrowthMap = new Map(
    registrationGrowth.map((row) => [row.date, Number(row.count)]),
  );

  return {
    users: {
      total: Object.values(userByStatus).reduce((sum, value) => sum + value, 0),
      pending: userByStatus.pending ?? 0,
      approved: userByStatus.approved ?? 0,
      rejected: userByStatus.rejected ?? 0,
      suspended: userByStatus.suspended ?? 0,
    },
    organizations: {
      total: Object.values(organizationByStatus).reduce((sum, value) => sum + value, 0),
      active: organizationByStatus.active ?? 0,
      suspended: organizationByStatus.suspended ?? 0,
      archived: organizationByStatus.archived ?? 0,
    },
    events: {
      total: Object.values(eventByStatus).reduce((sum, value) => sum + value, 0),
      draft: eventByStatus.draft ?? 0,
      published: eventByStatus.published ?? 0,
      ongoing: eventByStatus.ongoing ?? 0,
      completed: eventByStatus.completed ?? 0,
      cancelled: eventByStatus.cancelled ?? 0,
      archived: eventByStatus.archived ?? 0,
      active: (eventByStatus.published ?? 0) + (eventByStatus.ongoing ?? 0),
    },
    registrations: {
      total: Object.values(registrationByStatus).reduce((sum, value) => sum + value, 0),
      confirmed: registrationByStatus.confirmed ?? 0,
      pending: registrationByStatus.pending ?? 0,
      cancelled: registrationByStatus.cancelled ?? 0,
    },
    attendance: {
      total: Number(attendanceSummary[0]?.total ?? 0),
      uniqueAttendees: Number(attendanceSummary[0]?.uniqueAttendees ?? 0),
    },
    categories: {
      total: Number(categoryCount[0]?.count ?? 0),
    },
    growth: enumerateDates(growthStart, growthEnd).map((date) => ({
      date,
      users: userGrowthMap.get(date) ?? 0,
      organizations: organizationGrowthMap.get(date) ?? 0,
      events: eventGrowthMap.get(date) ?? 0,
      registrations: registrationGrowthMap.get(date) ?? 0,
    })),
    recentAudit: recentAudit.items,
  };
}
