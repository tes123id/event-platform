import type {
  AuthUser,
  CreateSessionRequest,
  EventSession,
  ReorderSessionsRequest,
  UpdateSessionRequest,
} from '@event-platform/shared';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '../../db/client';
import { attendances, auditLogs, eventSessions } from '../../db/schema';
import { AppError, ConflictError, NotFoundError } from '../../lib/app-error';
import {
  ensureEventWritable,
  ensureOrganizationActive,
  eventAuditValues,
  type EventAccess,
} from './event.service';
import { toEventSession } from './event.mappers';

type SessionRow = typeof eventSessions.$inferSelect;

function parseDate(value: string, field: string): Date {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new AppError(422, 'INVALID_DATE', `${field} tidak valid.`);
  }

  return date;
}

function optionalDate(value: string | null | undefined, field: string): Date | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  return parseDate(value, field);
}

function ensureSessionEditable(access: EventAccess): void {
  ensureEventWritable(access);

  if (access.event.status === 'completed') {
    throw new AppError(
      403,
      'EVENT_COMPLETED',
      'Event sudah selesai. Sesi tidak dapat diubah lagi.',
    );
  }
}

function validateSessionTimes(access: EventAccess, startsAt: Date, endsAt: Date): void {
  if (endsAt.getTime() <= startsAt.getTime()) {
    throw new AppError(
      422,
      'INVALID_SESSION_TIME',
      'Waktu selesai sesi harus setelah waktu mulai.',
    );
  }

  if (
    startsAt.getTime() < access.event.startsAt.getTime() ||
    endsAt.getTime() > access.event.endsAt.getTime()
  ) {
    throw new AppError(
      422,
      'SESSION_OUTSIDE_EVENT',
      'Jadwal sesi harus berada dalam rentang waktu event.',
    );
  }
}

function resolveCheckinWindow(
  startsAt: Date,
  endsAt: Date,
  opensInput: string | null | undefined,
  closesInput: string | null | undefined,
): { checkinOpensAt: Date; checkinClosesAt: Date } {
  const checkinOpensAt =
    optionalDate(opensInput, 'Pembukaan check-in') ?? new Date(startsAt.getTime() - 60 * 60 * 1000);
  const checkinClosesAt = optionalDate(closesInput, 'Penutupan check-in') ?? endsAt;

  if (checkinClosesAt.getTime() <= checkinOpensAt.getTime()) {
    throw new AppError(
      422,
      'INVALID_CHECKIN_WINDOW',
      'Penutupan check-in harus setelah pembukaan check-in.',
    );
  }

  return { checkinOpensAt, checkinClosesAt };
}

async function findSession(eventId: string, sessionId: string): Promise<SessionRow> {
  const rows = await db
    .select()
    .from(eventSessions)
    .where(and(eq(eventSessions.id, sessionId), eq(eventSessions.eventId, eventId)))
    .limit(1);
  const session = rows[0];

  if (!session) {
    throw new NotFoundError('Sesi tidak ditemukan.');
  }

  return session;
}

export async function listEventSessions(eventId: string): Promise<EventSession[]> {
  const rows = await db
    .select()
    .from(eventSessions)
    .where(eq(eventSessions.eventId, eventId))
    .orderBy(asc(eventSessions.sortOrder), asc(eventSessions.startsAt));

  return rows.map(toEventSession);
}

export async function createEventSession(
  actor: AuthUser,
  access: EventAccess,
  input: CreateSessionRequest,
  request?: Request,
): Promise<EventSession> {
  ensureSessionEditable(access);

  const startsAt = parseDate(input.startsAt, 'Waktu mulai sesi');
  const endsAt = parseDate(input.endsAt, 'Waktu selesai sesi');
  validateSessionTimes(access, startsAt, endsAt);
  const { checkinOpensAt, checkinClosesAt } = resolveCheckinWindow(
    startsAt,
    endsAt,
    input.checkinOpensAt,
    input.checkinClosesAt,
  );

  const maxRows = await db
    .select({
      max: sql<number>`coalesce(max(${eventSessions.sortOrder}), 0)`,
    })
    .from(eventSessions)
    .where(eq(eventSessions.eventId, access.event.id));
  const nextOrder = Number(maxRows[0]?.max ?? 0) + 1;

  const created = await db.transaction(async (tx) => {
    const rows = await tx
      .insert(eventSessions)
      .values({
        eventId: access.event.id,
        name: input.name,
        description: input.description ?? null,
        location: input.location ?? null,
        startsAt,
        endsAt,
        capacity: input.capacity ?? null,
        status: 'scheduled',
        checkinOpensAt,
        checkinClosesAt,
        sortOrder: nextOrder,
        isRequired: input.isRequired ?? false,
      })
      .returning();
    const session = rows[0];

    if (!session) {
      throw new Error('Gagal membuat sesi.');
    }

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'event_session',
        entityId: session.id,
        action: 'event.session.create',
        afterData: {
          name: session.name,
          startsAt: session.startsAt.toISOString(),
          endsAt: session.endsAt.toISOString(),
        },
        request,
      }),
    );

    return session;
  });

  return toEventSession(created);
}

export async function updateEventSession(
  actor: AuthUser,
  access: EventAccess,
  sessionId: string,
  input: UpdateSessionRequest,
  request?: Request,
): Promise<EventSession> {
  ensureSessionEditable(access);

  const session = await findSession(access.event.id, sessionId);

  if (session.status === 'archived') {
    throw new ConflictError('SESSION_ARCHIVED', 'Sesi yang sudah diarsipkan tidak dapat diubah.');
  }

  const startsAt =
    input.startsAt !== undefined ? parseDate(input.startsAt, 'Waktu mulai sesi') : session.startsAt;
  const endsAt =
    input.endsAt !== undefined ? parseDate(input.endsAt, 'Waktu selesai sesi') : session.endsAt;
  validateSessionTimes(access, startsAt, endsAt);

  const checkinOpensAt =
    input.checkinOpensAt !== undefined
      ? optionalDate(input.checkinOpensAt, 'Pembukaan check-in')
      : session.checkinOpensAt;
  const checkinClosesAt =
    input.checkinClosesAt !== undefined
      ? optionalDate(input.checkinClosesAt, 'Penutupan check-in')
      : session.checkinClosesAt;

  if (checkinOpensAt && checkinClosesAt && checkinClosesAt.getTime() <= checkinOpensAt.getTime()) {
    throw new AppError(
      422,
      'INVALID_CHECKIN_WINDOW',
      'Penutupan check-in harus setelah pembukaan check-in.',
    );
  }

  const update: Partial<SessionRow> = {
    startsAt,
    endsAt,
    checkinOpensAt,
    checkinClosesAt,
    updatedAt: new Date(),
  };

  if (input.name !== undefined) update.name = input.name;
  if (input.description !== undefined) update.description = input.description;
  if (input.location !== undefined) update.location = input.location;
  if (input.capacity !== undefined) update.capacity = input.capacity;
  if (input.isRequired !== undefined) update.isRequired = input.isRequired;

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(eventSessions)
      .set(update)
      .where(eq(eventSessions.id, session.id))
      .returning();
    const updatedSession = rows[0];

    if (!updatedSession) {
      throw new NotFoundError('Sesi tidak ditemukan.');
    }

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'event_session',
        entityId: updatedSession.id,
        action: 'event.session.update',
        beforeData: {
          name: session.name,
          startsAt: session.startsAt.toISOString(),
          endsAt: session.endsAt.toISOString(),
        },
        afterData: {
          name: updatedSession.name,
          startsAt: updatedSession.startsAt.toISOString(),
          endsAt: updatedSession.endsAt.toISOString(),
        },
        request,
      }),
    );

    return updatedSession;
  });

  return toEventSession(updated);
}

export async function reorderEventSessions(
  actor: AuthUser,
  access: EventAccess,
  input: ReorderSessionsRequest,
  request?: Request,
): Promise<EventSession[]> {
  ensureSessionEditable(access);

  const sessions = await db
    .select()
    .from(eventSessions)
    .where(eq(eventSessions.eventId, access.event.id))
    .orderBy(asc(eventSessions.sortOrder), asc(eventSessions.startsAt));

  const byId = new Map(sessions.map((session) => [session.id, session]));

  for (const sessionId of input.sessionIds) {
    if (!byId.has(sessionId)) {
      throw new NotFoundError('Salah satu sesi tidak ditemukan pada event ini.');
    }
  }

  await db.transaction(async (tx) => {
    for (const [index, sessionId] of input.sessionIds.entries()) {
      await tx
        .update(eventSessions)
        .set({ sortOrder: index + 1, updatedAt: new Date() })
        .where(eq(eventSessions.id, sessionId));
    }

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'event',
        entityId: access.event.id,
        action: 'event.session.reorder',
        afterData: { sessionIds: input.sessionIds },
        request,
      }),
    );
  });

  return listEventSessions(access.event.id);
}

export async function unarchiveEventSession(
  actor: AuthUser,
  access: EventAccess,
  sessionId: string,
  request?: Request,
): Promise<EventSession> {
  ensureOrganizationActive(access.organization.status);
  const session = await findSession(access.event.id, sessionId);

  if (session.status !== 'archived') {
    throw new ConflictError('SESSION_NOT_ARCHIVED', 'Sesi belum diarsipkan.');
  }

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(eventSessions)
      .set({ status: 'scheduled', archivedAt: null, updatedAt: new Date() })
      .where(eq(eventSessions.id, session.id))
      .returning();
    const restored = rows[0];

    if (!restored) {
      throw new NotFoundError('Sesi tidak ditemukan.');
    }

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'event_session',
        entityId: restored.id,
        action: 'event.session.unarchive',
        beforeData: { status: 'archived' },
        afterData: { status: restored.status },
        request,
      }),
    );

    return restored;
  });

  return toEventSession(updated);
}

export async function deleteEventSession(
  actor: AuthUser,
  access: EventAccess,
  sessionId: string,
  reason: string,
  request?: Request,
): Promise<void> {
  ensureOrganizationActive(access.organization.status);
  const session = await findSession(access.event.id, sessionId);
  const attendanceRows = await db
    .select({ count: count() })
    .from(attendances)
    .where(eq(attendances.sessionId, session.id));

  await db.transaction(async (tx) => {
    await tx.delete(attendances).where(eq(attendances.sessionId, session.id));
    await tx.delete(eventSessions).where(eq(eventSessions.id, session.id));

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'event_session',
        entityId: session.id,
        action: 'event.session.delete',
        beforeData: {
          name: session.name,
          status: session.status,
          attendances: Number(attendanceRows[0]?.count ?? 0),
          reason,
        },
        afterData: { deleted: true },
        request,
      }),
    );
  });
}

export async function archiveEventSession(
  actor: AuthUser,
  access: EventAccess,
  sessionId: string,
  request?: Request,
): Promise<EventSession> {
  ensureEventWritable(access);

  const session = await findSession(access.event.id, sessionId);

  if (session.status === 'archived') {
    throw new ConflictError('SESSION_ARCHIVED', 'Sesi sudah diarsipkan.');
  }

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(eventSessions)
      .set({ status: 'archived', archivedAt: new Date(), updatedAt: new Date() })
      .where(eq(eventSessions.id, session.id))
      .returning();
    const archived = rows[0];

    if (!archived) {
      throw new NotFoundError('Sesi tidak ditemukan.');
    }

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'event_session',
        entityId: archived.id,
        action: 'event.session.archive',
        beforeData: { status: session.status },
        afterData: { status: 'archived' },
        request,
      }),
    );

    return archived;
  });

  return toEventSession(updated);
}
