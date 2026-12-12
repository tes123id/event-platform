import type {
  AttendanceManualRequest,
  AttendancePreview,
  AttendanceResult,
  AttendanceRow,
  AttendanceSearchRow,
  AttendanceVerifyRequest,
  OperatorContext,
  OperatorEvent,
  PermissionKey,
  RoleKey,
} from '@event-platform/shared';
import { PERMISSION_KEYS, ROLE_PERMISSIONS } from '@event-platform/shared';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '../../db/client';
import {
  attendanceLogs,
  attendances,
  auditLogs,
  eventSessions,
  eventStaff,
  eventStaffSessions,
  events,
  organizationMembers,
  participantQrTokens,
  participants,
  registrations,
  rolePermissions,
  roles,
  users,
} from '../../db/schema';
import { AppError, ConflictError, ForbiddenError, NotFoundError } from '../../lib/app-error';
import { hmacSha256Hex } from '../../lib/crypto';
import { eventAuditValues, type EventAccess } from '../events/event.service';

type SessionRow = typeof eventSessions.$inferSelect;

function parseSessionId(input: string): string {
  if (!input) {
    throw new AppError(422, 'SESSION_REQUIRED', 'Sesi wajib dipilih.');
  }
  return input;
}

export async function getSessionEventId(sessionId: string): Promise<string> {
  const rows = await db
    .select({ eventId: eventSessions.eventId })
    .from(eventSessions)
    .where(eq(eventSessions.id, sessionId))
    .limit(1);
  const row = rows[0];

  if (!row) {
    throw new NotFoundError('Sesi tidak ditemukan.');
  }

  return row.eventId;
}

async function getSessionForEvent(eventId: string, sessionId: string): Promise<SessionRow> {
  const rows = await db
    .select()
    .from(eventSessions)
    .where(and(eq(eventSessions.id, sessionId), eq(eventSessions.eventId, eventId)))
    .limit(1);
  const session = rows[0];

  if (!session) {
    throw new NotFoundError('Sesi tidak ditemukan pada event ini.');
  }

  return session;
}

export function assertSessionScope(access: EventAccess, sessionId: string): void {
  if (!access.eventStaff) {
    return;
  }

  if (access.eventStaff.allSessions) {
    return;
  }

  if (!access.eventStaff.sessionIds.includes(sessionId)) {
    throw new ForbiddenError('Sesi ini tidak termasuk dalam penugasan Anda.');
  }
}

function assertCheckinWindow(access: EventAccess, session: SessionRow): void {
  if (access.event.status !== 'published' && access.event.status !== 'ongoing') {
    throw new AppError(409, 'EVENT_NOT_ACTIVE', 'Event tidak menerima check-in.');
  }

  if (session.status !== 'scheduled') {
    throw new AppError(409, 'SESSION_NOT_ACTIVE', 'Sesi ini tidak menerima check-in.');
  }

  const now = new Date();
  const opensAt = session.checkinOpensAt ?? session.startsAt;
  const closesAt = session.checkinClosesAt ?? session.endsAt;

  if (now.getTime() < opensAt.getTime() || now.getTime() > closesAt.getTime()) {
    throw new AppError(
      409,
      'CHECKIN_WINDOW_CLOSED',
      'Check-in hanya dapat dilakukan pada window sesi yang aktif.',
    );
  }
}

async function findActiveAttendance(sessionId: string, registrationId: string) {
  const rows = await db
    .select({
      id: attendances.id,
      checkedInAt: attendances.checkedInAt,
    })
    .from(attendances)
    .where(
      and(
        eq(attendances.sessionId, sessionId),
        eq(attendances.registrationId, registrationId),
        isNull(attendances.revokedAt),
      ),
    )
    .limit(1);

  return rows[0];
}

type ResolvedQrRegistration = {
  session: SessionRow;
  registration: {
    id: string;
    registrationNumber: string;
    participantName: string;
    email: string | null;
  };
};

async function resolveQrRegistration(
  access: EventAccess,
  input: AttendanceVerifyRequest,
): Promise<ResolvedQrRegistration> {
  const sessionId = parseSessionId(input.sessionId);
  assertSessionScope(access, sessionId);
  const session = await getSessionForEvent(access.event.id, sessionId);
  assertCheckinWindow(access, session);

  const tokenHash = hmacSha256Hex(input.qrToken);
  const rows = await db
    .select({
      token: participantQrTokens,
      registration: registrations,
      participant: participants,
    })
    .from(participantQrTokens)
    .innerJoin(registrations, eq(participantQrTokens.registrationId, registrations.id))
    .innerJoin(participants, eq(registrations.participantId, participants.id))
    .where(eq(participantQrTokens.tokenHash, tokenHash))
    .limit(1);
  const row = rows[0];

  if (!row) {
    throw new AppError(404, 'QR_INVALID', 'QR tidak valid.');
  }
  if (row.token.revokedAt) {
    throw new AppError(410, 'QR_REVOKED', 'QR sudah dicabut.');
  }
  if (row.registration.eventId !== access.event.id) {
    throw new AppError(409, 'WRONG_EVENT', 'QR bukan untuk event ini.');
  }
  if (row.registration.status !== 'confirmed') {
    throw new AppError(
      409,
      'REGISTRATION_NOT_ELIGIBLE',
      'Registrasi peserta belum memenuhi syarat check-in.',
    );
  }

  return {
    session,
    registration: {
      id: row.registration.id,
      registrationNumber: row.registration.registrationNumber,
      participantName: row.participant.name,
      email: row.participant.email,
    },
  };
}

async function insertAttendance(
  actor: { id: string; name: string },
  access: EventAccess,
  session: SessionRow,
  registration: {
    id: string;
    registrationNumber: string;
    participantName: string;
  },
  method: 'qr' | 'manual',
  notes: string | undefined,
  request?: Request,
): Promise<AttendanceResult> {
  const existing = await findActiveAttendance(session.id, registration.id);

  if (existing) {
    throw new ConflictError(
      'ALREADY_CHECKED_IN',
      'Peserta sudah melakukan check-in pada sesi ini.',
      { checkedInAt: existing.checkedInAt.toISOString() },
    );
  }

  const checkedInAt = await db.transaction(async (tx) => {
    const rows = await tx
      .insert(attendances)
      .values({
        sessionId: session.id,
        registrationId: registration.id,
        checkedInAt: new Date(),
        checkedInBy: actor.id,
        method,
        notes: notes ?? null,
      })
      .onConflictDoNothing()
      .returning({ id: attendances.id, checkedInAt: attendances.checkedInAt });
    const attendance = rows[0];

    // Partial unique index menangani race dua request check-in bersamaan.
    if (!attendance) {
      return null;
    }

    await tx.insert(attendanceLogs).values({
      attendanceId: attendance.id,
      action: 'created',
      actorId: actor.id,
      metadata: { method, registrationId: registration.id, sessionId: session.id },
    });

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'attendance',
        entityId: attendance.id,
        action: 'attendance.check_in',
        afterData: {
          registrationId: registration.id,
          sessionId: session.id,
          method,
        },
        request,
      }),
    );

    return attendance.checkedInAt;
  });

  if (!checkedInAt) {
    const duplicate = await findActiveAttendance(session.id, registration.id);
    throw new ConflictError(
      'ALREADY_CHECKED_IN',
      'Peserta sudah melakukan check-in pada sesi ini.',
      duplicate ? { checkedInAt: duplicate.checkedInAt.toISOString() } : undefined,
    );
  }

  return {
    status: 'checked_in',
    participant: {
      name: registration.participantName,
      registrationNumber: registration.registrationNumber,
    },
    session: {
      id: session.id,
      name: session.name,
    },
    checkedInAt: checkedInAt.toISOString(),
  };
}

export async function previewQrAttendance(
  access: EventAccess,
  input: AttendanceVerifyRequest,
): Promise<AttendancePreview> {
  const { session, registration } = await resolveQrRegistration(access, input);
  const existing = await findActiveAttendance(session.id, registration.id);

  return {
    status: existing ? 'already_checked_in' : 'ready',
    registrationId: registration.id,
    participant: {
      name: registration.participantName,
      registrationNumber: registration.registrationNumber,
      email: registration.email,
    },
    session: {
      id: session.id,
      name: session.name,
    },
    checkedInAt: existing?.checkedInAt.toISOString() ?? null,
  };
}

export async function verifyQrAttendance(
  actor: { id: string; name: string },
  access: EventAccess,
  input: AttendanceVerifyRequest,
  request?: Request,
): Promise<AttendanceResult> {
  const { session, registration } = await resolveQrRegistration(access, input);

  return insertAttendance(
    actor,
    access,
    session,
    {
      id: registration.id,
      registrationNumber: registration.registrationNumber,
      participantName: registration.participantName,
    },
    'qr',
    undefined,
    request,
  );
}

export async function manualCheckin(
  actor: { id: string; name: string },
  access: EventAccess,
  input: AttendanceManualRequest,
  request?: Request,
): Promise<AttendanceResult> {
  const sessionId = parseSessionId(input.sessionId);
  assertSessionScope(access, sessionId);
  const session = await getSessionForEvent(access.event.id, sessionId);
  assertCheckinWindow(access, session);

  const rows = await db
    .select({
      registration: registrations,
      participant: participants,
    })
    .from(registrations)
    .innerJoin(participants, eq(registrations.participantId, participants.id))
    .where(
      and(eq(registrations.id, input.registrationId), eq(registrations.eventId, access.event.id)),
    )
    .limit(1);
  const row = rows[0];

  if (!row) {
    throw new NotFoundError('Registrasi tidak ditemukan.');
  }
  if (row.registration.status !== 'confirmed') {
    throw new AppError(
      409,
      'REGISTRATION_NOT_ELIGIBLE',
      'Hanya registrasi confirmed yang dapat check-in.',
    );
  }

  return insertAttendance(
    actor,
    access,
    session,
    {
      id: row.registration.id,
      registrationNumber: row.registration.registrationNumber,
      participantName: row.participant.name,
    },
    'manual',
    input.notes,
    request,
  );
}

export async function listSessionAttendances(
  access: EventAccess,
  sessionId: string,
): Promise<AttendanceRow[]> {
  assertSessionScope(access, sessionId);
  await getSessionForEvent(access.event.id, sessionId);

  const rows = await db
    .select({
      id: attendances.id,
      registrationId: attendances.registrationId,
      registrationNumber: registrations.registrationNumber,
      participantName: participants.name,
      checkedInAt: attendances.checkedInAt,
      method: attendances.method,
      notes: attendances.notes,
      operatorName: users.name,
      revokedAt: attendances.revokedAt,
    })
    .from(attendances)
    .innerJoin(registrations, eq(attendances.registrationId, registrations.id))
    .innerJoin(participants, eq(registrations.participantId, participants.id))
    .leftJoin(users, eq(attendances.checkedInBy, users.id))
    .where(and(eq(attendances.sessionId, sessionId), isNull(attendances.revokedAt)))
    .orderBy(desc(attendances.checkedInAt));

  return rows.map((row) => ({
    id: row.id,
    registrationId: row.registrationId,
    registrationNumber: row.registrationNumber,
    participantName: row.participantName,
    checkedInAt: row.checkedInAt.toISOString(),
    method: row.method,
    notes: row.notes,
    operatorName: row.operatorName,
    revokedAt: row.revokedAt?.toISOString() ?? null,
  }));
}

export async function searchAttendanceParticipants(
  eventId: string,
  query: string,
  sessionId?: string,
): Promise<AttendanceSearchRow[]> {
  if (sessionId) {
    const sessionRows = await db
      .select({ id: eventSessions.id })
      .from(eventSessions)
      .where(and(eq(eventSessions.id, sessionId), eq(eventSessions.eventId, eventId)))
      .limit(1);

    if (!sessionRows[0]) {
      throw new NotFoundError('Sesi tidak ditemukan pada event ini.');
    }
  }

  const pattern = `%${query}%`;
  const searchCondition = query
    ? or(
        sql`${participants.name} ILIKE ${pattern}`,
        sql`${participants.email}::text ILIKE ${pattern}`,
        sql`${registrations.registrationNumber} ILIKE ${pattern}`,
      )
    : undefined;

  const rows = await db
    .select({
      registrationId: registrations.id,
      registrationNumber: registrations.registrationNumber,
      participantName: participants.name,
      participantEmail: participants.email,
      status: registrations.status,
      checkedInAt: attendances.checkedInAt,
    })
    .from(registrations)
    .innerJoin(participants, eq(registrations.participantId, participants.id))
    .leftJoin(
      attendances,
      and(
        eq(attendances.registrationId, registrations.id),
        isNull(attendances.revokedAt),
        sessionId ? eq(attendances.sessionId, sessionId) : sql`false`,
      ),
    )
    .where(
      and(
        eq(registrations.eventId, eventId),
        eq(registrations.status, 'confirmed'),
        ...(searchCondition ? [searchCondition] : []),
      ),
    )
    .orderBy(asc(participants.name))
    .limit(50);

  return rows.map((row) => ({
    ...row,
    checkedInAt: row.checkedInAt?.toISOString() ?? null,
  }));
}

export async function revokeAttendance(
  actor: { id: string; name: string },
  access: EventAccess,
  attendanceId: string,
  reason: string,
  request?: Request,
): Promise<void> {
  const rows = await db
    .select({
      attendance: attendances,
      session: eventSessions,
    })
    .from(attendances)
    .innerJoin(eventSessions, eq(attendances.sessionId, eventSessions.id))
    .where(and(eq(attendances.id, attendanceId), eq(eventSessions.eventId, access.event.id)))
    .limit(1);
  const row = rows[0];

  if (!row) {
    throw new NotFoundError('Attendance tidak ditemukan.');
  }
  if (row.attendance.revokedAt) {
    throw new ConflictError('ATTENDANCE_REVOKED', 'Attendance sudah dicabut.');
  }

  await db.transaction(async (tx) => {
    await tx
      .update(attendances)
      .set({
        revokedAt: new Date(),
        revokedBy: actor.id,
        revokeReason: reason,
      })
      .where(eq(attendances.id, attendanceId));

    await tx.insert(attendanceLogs).values({
      attendanceId,
      action: 'revoked',
      actorId: actor.id,
      metadata: { reason },
    });

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'attendance',
        entityId: attendanceId,
        action: 'attendance.revoke',
        beforeData: { status: 'valid' },
        afterData: { status: 'revoked', reason },
        request,
      }),
    );
  });
}

export async function getOperatorContext(userId: string): Promise<OperatorContext> {
  const membershipRows = await db
    .select({
      organizationId: organizationMembers.organizationId,
      roleKey: organizationMembers.roleKey,
      roleScope: roles.scope,
      roleIsSystem: roles.isSystem,
      permissionKey: rolePermissions.permissionKey,
    })
    .from(organizationMembers)
    .innerJoin(roles, eq(roles.key, organizationMembers.roleKey))
    .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
    .where(and(eq(organizationMembers.userId, userId), eq(organizationMembers.status, 'active')));

  const membershipMap = new Map<
    string,
    { roleScope: string; roleIsSystem: boolean; roleKey: string; permissions: Set<string> }
  >();

  for (const row of membershipRows) {
    const current = membershipMap.get(row.organizationId) ?? {
      roleScope: row.roleScope,
      roleIsSystem: row.roleIsSystem,
      roleKey: row.roleKey,
      permissions: new Set<string>(),
    };

    if (row.permissionKey) {
      current.permissions.add(row.permissionKey);
    }

    membershipMap.set(row.organizationId, current);
  }

  const attendancePermissions: PermissionKey[] = [
    PERMISSION_KEYS.ATTENDANCE_SCAN,
    PERMISSION_KEYS.ATTENDANCE_MANUAL,
    PERMISSION_KEYS.ATTENDANCE_CORRECT,
  ];
  const managerOrganizationIds = [...membershipMap.entries()]
    .filter(([, membership]) => {
      if (membership.roleScope !== 'organization') {
        return false;
      }

      const permissions: readonly string[] = membership.roleIsSystem
        ? ((ROLE_PERMISSIONS[membership.roleKey as RoleKey] ?? []) as PermissionKey[])
        : [...membership.permissions];

      return attendancePermissions.some((permission) => permissions.includes(permission));
    })
    .map(([organizationId]) => organizationId);
  const managerEvents =
    managerOrganizationIds.length > 0
      ? await db
          .select()
          .from(events)
          .where(
            and(
              inArray(events.organizationId, managerOrganizationIds),
              inArray(events.status, ['published', 'ongoing']),
            ),
          )
          .orderBy(asc(events.startsAt))
      : [];

  const staffRows = await db
    .select({
      staff: eventStaff,
      event: events,
    })
    .from(eventStaff)
    .innerJoin(events, eq(eventStaff.eventId, events.id))
    .where(and(eq(eventStaff.userId, userId), inArray(events.status, ['published', 'ongoing'])));

  const staffEventMap = new Map(staffRows.map((row) => [row.event.id, row.staff]));
  const eventMap = new Map<string, typeof events.$inferSelect>();

  for (const event of managerEvents) {
    eventMap.set(event.id, event);
  }
  for (const row of staffRows) {
    eventMap.set(row.event.id, row.event);
  }

  const eventIds = [...eventMap.keys()];

  if (eventIds.length === 0) {
    return { events: [] };
  }

  const allSessions = await db
    .select()
    .from(eventSessions)
    .where(and(inArray(eventSessions.eventId, eventIds), eq(eventSessions.status, 'scheduled')))
    .orderBy(asc(eventSessions.startsAt));

  const scopedSessionRows =
    staffRows.length > 0
      ? await db
          .select({
            eventStaffId: eventStaffSessions.eventStaffId,
            sessionId: eventStaffSessions.sessionId,
          })
          .from(eventStaffSessions)
          .where(
            inArray(
              eventStaffSessions.eventStaffId,
              staffRows.map((row) => row.staff.id),
            ),
          )
      : [];
  const sessionsByStaff = new Map<string, Set<string>>();

  for (const row of scopedSessionRows) {
    const current = sessionsByStaff.get(row.eventStaffId) ?? new Set<string>();
    current.add(row.sessionId);
    sessionsByStaff.set(row.eventStaffId, current);
  }

  const result: OperatorEvent[] = [];

  for (const event of eventMap.values()) {
    const staff = staffEventMap.get(event.id);
    const isManager = managerOrganizationIds.includes(event.organizationId);
    const assignedSessionIds = staff ? (sessionsByStaff.get(staff.id) ?? new Set()) : null;
    const sessions = allSessions.filter((session) => {
      if (session.eventId !== event.id) {
        return false;
      }
      if (isManager) {
        return true;
      }
      if (!staff) {
        return false;
      }
      return staff.allSessions || assignedSessionIds?.has(session.id) === true;
    });

    result.push({
      id: event.id,
      organizationId: event.organizationId,
      name: event.name,
      slug: event.slug,
      status: event.status,
      timezone: event.timezone,
      sessions: sessions.map((session) => ({
        id: session.id,
        name: session.name,
        startsAt: session.startsAt.toISOString(),
        endsAt: session.endsAt.toISOString(),
        status: session.status,
        checkinOpensAt: session.checkinOpensAt?.toISOString() ?? null,
        checkinClosesAt: session.checkinClosesAt?.toISOString() ?? null,
      })),
    });
  }

  return { events: result };
}
