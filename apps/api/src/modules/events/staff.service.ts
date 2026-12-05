import type {
  AuthUser,
  AssignStaffRequest,
  EventStaffMember,
  OrganizationMember,
  RoleKey,
  UpdateStaffRequest,
} from '@event-platform/shared';
import { ROLE_PERMISSIONS } from '@event-platform/shared';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '../../db/client';
import {
  auditLogs,
  eventSessions,
  eventStaff,
  eventStaffSessions,
  organizationMembers,
  roles,
  users,
} from '../../db/schema';
import { AppError, ConflictError, ForbiddenError, NotFoundError } from '../../lib/app-error';
import { ensureEventWritable, eventAuditValues, type EventAccess } from './event.service';
import { createNotification } from '../notifications/notification.service';
import { toEventStaff } from './event.mappers';

type StaffRow = typeof eventStaff.$inferSelect;

export async function listStaffCandidates(access: EventAccess): Promise<OrganizationMember[]> {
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
        eq(organizationMembers.organizationId, access.event.organizationId),
        eq(organizationMembers.status, 'active'),
      ),
    )
    .orderBy(asc(users.name));

  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    name: row.name,
    email: row.email,
    roleKey: row.roleKey,
    roleName: row.roleName,
    status: row.status,
    joinedAt: row.joinedAt.toISOString(),
  }));
}

async function validateStaffSessions(
  eventId: string,
  sessionIds: string[] | undefined,
): Promise<string[]> {
  const ids = [...new Set(sessionIds ?? [])];

  if (ids.length === 0) {
    return [];
  }

  const rows = await db
    .select({ id: eventSessions.id })
    .from(eventSessions)
    .where(and(eq(eventSessions.eventId, eventId), inArray(eventSessions.id, ids)));

  if (rows.length !== ids.length) {
    throw new AppError(
      422,
      'INVALID_SESSION_SCOPE',
      'Salah satu sesi yang dipilih tidak berada pada event ini.',
    );
  }

  return ids;
}

async function findStaff(eventId: string, staffId: string): Promise<StaffRow> {
  const rows = await db
    .select()
    .from(eventStaff)
    .where(and(eq(eventStaff.id, staffId), eq(eventStaff.eventId, eventId)))
    .limit(1);
  const staff = rows[0];

  if (!staff) {
    throw new NotFoundError('Staff event tidak ditemukan.');
  }

  return staff;
}

export async function listEventStaff(eventId: string): Promise<EventStaffMember[]> {
  const rows = await db
    .select({
      staff: eventStaff,
      name: users.name,
      email: users.email,
    })
    .from(eventStaff)
    .innerJoin(users, eq(eventStaff.userId, users.id))
    .where(eq(eventStaff.eventId, eventId))
    .orderBy(asc(eventStaff.createdAt));

  const staffIds = rows.map((row) => row.staff.id);
  const sessionRows =
    staffIds.length > 0
      ? await db
          .select({
            eventStaffId: eventStaffSessions.eventStaffId,
            sessionId: eventStaffSessions.sessionId,
          })
          .from(eventStaffSessions)
          .where(inArray(eventStaffSessions.eventStaffId, staffIds))
      : [];

  const sessionsByStaff = new Map<string, string[]>();

  for (const session of sessionRows) {
    const existing = sessionsByStaff.get(session.eventStaffId) ?? [];
    existing.push(session.sessionId);
    sessionsByStaff.set(session.eventStaffId, existing);
  }

  return rows.map((row) =>
    toEventStaff(
      row.staff,
      { name: row.name, email: row.email },
      sessionsByStaff.get(row.staff.id) ?? [],
    ),
  );
}

function assertCanAssignStaffRole(access: EventAccess, roleKey: string): void {
  const rolePermissions = ROLE_PERMISSIONS[roleKey as RoleKey] ?? [];
  const canGrantAll = rolePermissions.every((permission) =>
    access.permissions.includes(permission),
  );

  if (!canGrantAll) {
    throw new ForbiddenError(
      'Anda tidak dapat menugaskan role dengan izin yang melebihi akses Anda.',
    );
  }
}

export async function assignEventStaff(
  actor: AuthUser,
  access: EventAccess,
  input: AssignStaffRequest,
  request?: Request,
): Promise<EventStaffMember> {
  ensureEventWritable(access);
  assertCanAssignStaffRole(access, input.roleKey);

  const membershipRows = await db
    .select({ userId: organizationMembers.userId })
    .from(organizationMembers)
    .where(
      and(
        eq(organizationMembers.organizationId, access.event.organizationId),
        eq(organizationMembers.userId, input.userId),
        eq(organizationMembers.status, 'active'),
      ),
    )
    .limit(1);

  if (membershipRows.length === 0) {
    throw new AppError(
      422,
      'TARGET_NOT_MEMBER',
      'Pengguna harus menjadi anggota aktif organisasi sebelum ditugaskan ke event.',
    );
  }

  const existingRows = await db
    .select({ id: eventStaff.id })
    .from(eventStaff)
    .where(and(eq(eventStaff.eventId, access.event.id), eq(eventStaff.userId, input.userId)))
    .limit(1);

  if (existingRows.length > 0) {
    throw new ConflictError('STAFF_ALREADY_ASSIGNED', 'Pengguna sudah ditugaskan pada event ini.');
  }

  const allSessions = input.allSessions !== false;
  const sessionIds = allSessions
    ? []
    : await validateStaffSessions(access.event.id, input.sessionIds);

  if (!allSessions && sessionIds.length === 0) {
    throw new AppError(
      422,
      'SESSION_SCOPE_REQUIRED',
      'Pilih minimal satu sesi atau izinkan akses ke semua sesi.',
    );
  }

  const created = await db.transaction(async (tx) => {
    const rows = await tx
      .insert(eventStaff)
      .values({
        eventId: access.event.id,
        userId: input.userId,
        roleKey: input.roleKey,
        allSessions,
      })
      .returning();
    const staff = rows[0];

    if (!staff) {
      throw new Error('Gagal menugaskan staff.');
    }

    if (!allSessions && sessionIds.length > 0) {
      await tx.insert(eventStaffSessions).values(
        sessionIds.map((sessionId) => ({
          eventStaffId: staff.id,
          sessionId,
        })),
      );
    }

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'event_staff',
        entityId: staff.id,
        action: 'event.staff.assign',
        afterData: {
          userId: staff.userId,
          roleKey: staff.roleKey,
          allSessions: staff.allSessions,
          sessionIds,
        },
        request,
      }),
    );

    return staff;
  });

  const userRows = await db
    .select({ name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, created.userId))
    .limit(1);
  const user = userRows[0];

  const roleName = created.roleKey === 'checkin_operator' ? 'Check-in Operator' : 'Event Staff';
  await createNotification({
    userId: created.userId,
    type: 'event.staff.assigned',
    title: 'Ditugaskan ke event',
    message: `Anda ditugaskan sebagai ${roleName} pada event ${access.event.name}.`,
    url: `/app/events/${access.event.id}`,
  });

  return toEventStaff(
    created,
    { name: user?.name ?? 'Unknown', email: user?.email ?? '' },
    sessionIds,
  );
}

export async function updateEventStaff(
  actor: AuthUser,
  access: EventAccess,
  staffId: string,
  input: UpdateStaffRequest,
  request?: Request,
): Promise<EventStaffMember> {
  ensureEventWritable(access);

  const staff = await findStaff(access.event.id, staffId);
  const roleKey = input.roleKey ?? staff.roleKey;
  assertCanAssignStaffRole(access, roleKey);
  const allSessions = input.allSessions ?? staff.allSessions;

  let sessionIds: string[] = [];

  if (!allSessions) {
    if (input.sessionIds !== undefined) {
      sessionIds = await validateStaffSessions(access.event.id, input.sessionIds);
    } else {
      const existingSessions = await db
        .select({ sessionId: eventStaffSessions.sessionId })
        .from(eventStaffSessions)
        .where(eq(eventStaffSessions.eventStaffId, staff.id));
      sessionIds = existingSessions.map((session) => session.sessionId);
    }
  }

  if (!allSessions && sessionIds.length === 0) {
    throw new AppError(
      422,
      'SESSION_SCOPE_REQUIRED',
      'Pilih minimal satu sesi atau izinkan akses ke semua sesi.',
    );
  }

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(eventStaff)
      .set({ roleKey, allSessions })
      .where(eq(eventStaff.id, staff.id))
      .returning();
    const updatedStaff = rows[0];

    if (!updatedStaff) {
      throw new NotFoundError('Staff event tidak ditemukan.');
    }

    await tx.delete(eventStaffSessions).where(eq(eventStaffSessions.eventStaffId, staff.id));

    if (!allSessions && sessionIds.length > 0) {
      await tx.insert(eventStaffSessions).values(
        sessionIds.map((sessionId) => ({
          eventStaffId: staff.id,
          sessionId,
        })),
      );
    }

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'event_staff',
        entityId: staff.id,
        action: 'event.staff.update',
        beforeData: {
          roleKey: staff.roleKey,
          allSessions: staff.allSessions,
        },
        afterData: {
          roleKey: updatedStaff.roleKey,
          allSessions: updatedStaff.allSessions,
          sessionIds,
        },
        request,
      }),
    );

    return updatedStaff;
  });

  const userRows = await db
    .select({ name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, updated.userId))
    .limit(1);
  const user = userRows[0];

  return toEventStaff(
    updated,
    { name: user?.name ?? 'Unknown', email: user?.email ?? '' },
    sessionIds,
  );
}

export async function removeEventStaff(
  actor: AuthUser,
  access: EventAccess,
  staffId: string,
  request?: Request,
): Promise<void> {
  ensureEventWritable(access);

  const staff = await findStaff(access.event.id, staffId);

  await db.transaction(async (tx) => {
    await tx.delete(eventStaff).where(eq(eventStaff.id, staff.id));

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'event_staff',
        entityId: staff.id,
        action: 'event.staff.remove',
        beforeData: {
          userId: staff.userId,
          roleKey: staff.roleKey,
        },
        afterData: { removed: true },
        request,
      }),
    );
  });
}
