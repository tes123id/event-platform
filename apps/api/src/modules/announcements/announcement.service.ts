import type { AuthUser, EventAnnouncement, EventAnnouncementRequest } from '@event-platform/shared';
import { and, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '../../db/client';
import {
  attendances,
  auditLogs,
  eventAnnouncements,
  eventSessions,
  participants,
  registrations,
  users,
} from '../../db/schema';
import { AppError } from '../../lib/app-error';
import { sendEventAnnouncementEmail } from '../../lib/mailer';
import {
  ensureOrganizationActive,
  eventAuditValues,
  type EventAccess,
} from '../events/event.service';

const MAX_ANNOUNCEMENT_RECIPIENTS = 200;

type AnnouncementRow = typeof eventAnnouncements.$inferSelect;

function toEventAnnouncement(
  row: AnnouncementRow,
  createdByName: string | null,
): EventAnnouncement {
  return {
    id: row.id,
    subject: row.subject,
    message: row.message,
    audience: row.audience,
    sessionId: row.sessionId,
    recipientCount: row.recipientCount,
    sentCount: row.sentCount,
    failedCount: row.failedCount,
    createdAt: row.createdAt.toISOString(),
    createdByName,
  };
}

export async function listEventAnnouncements(access: EventAccess): Promise<EventAnnouncement[]> {
  const rows = await db
    .select({
      announcement: eventAnnouncements,
      createdByName: users.name,
    })
    .from(eventAnnouncements)
    .leftJoin(users, eq(eventAnnouncements.createdBy, users.id))
    .where(eq(eventAnnouncements.eventId, access.event.id))
    .orderBy(desc(eventAnnouncements.createdAt));

  return rows.map((row) => toEventAnnouncement(row.announcement, row.createdByName));
}

export async function sendEventAnnouncement(
  actor: AuthUser,
  access: EventAccess,
  input: EventAnnouncementRequest,
  request?: Request,
): Promise<EventAnnouncement> {
  ensureOrganizationActive(access.organization.status);

  if (access.event.status === 'archived') {
    throw new AppError(
      403,
      'EVENT_ARCHIVED',
      'Event yang diarsipkan tidak dapat dikirimi pengumuman.',
    );
  }

  if (input.audience === 'checked_in' && input.sessionId) {
    const sessionRows = await db
      .select({ id: eventSessions.id })
      .from(eventSessions)
      .where(and(eq(eventSessions.id, input.sessionId), eq(eventSessions.eventId, access.event.id)))
      .limit(1);

    if (sessionRows.length === 0) {
      throw new AppError(422, 'INVALID_SESSION_SCOPE', 'Sesi tidak berada pada event ini.');
    }
  }

  const recipientRows =
    input.audience === 'checked_in'
      ? await db
          .selectDistinct({
            name: participants.name,
            email: participants.email,
          })
          .from(registrations)
          .innerJoin(participants, eq(registrations.participantId, participants.id))
          .innerJoin(attendances, eq(attendances.registrationId, registrations.id))
          .innerJoin(eventSessions, eq(attendances.sessionId, eventSessions.id))
          .where(
            and(
              eq(registrations.eventId, access.event.id),
              eq(registrations.status, 'confirmed'),
              eq(eventSessions.eventId, access.event.id),
              isNull(attendances.revokedAt),
              isNotNull(participants.email),
              input.sessionId ? eq(attendances.sessionId, input.sessionId) : undefined,
            ),
          )
      : await db
          .selectDistinct({
            name: participants.name,
            email: participants.email,
          })
          .from(registrations)
          .innerJoin(participants, eq(registrations.participantId, participants.id))
          .where(
            and(
              eq(registrations.eventId, access.event.id),
              inArray(
                registrations.status,
                input.audience === 'pending' ? ['pending'] : ['confirmed'],
              ),
              isNotNull(participants.email),
            ),
          );

  const recipients = [
    ...new Map(
      recipientRows
        .filter((row): row is { name: string; email: string } => Boolean(row.email))
        .map((row) => [row.email.toLowerCase(), row]),
    ).values(),
  ];

  if (recipients.length === 0) {
    throw new AppError(
      422,
      'NO_RECIPIENTS',
      'Tidak ada peserta dengan email yang sesuai dengan audiens tersebut.',
    );
  }

  if (recipients.length > MAX_ANNOUNCEMENT_RECIPIENTS) {
    throw new AppError(
      422,
      'ANNOUNCEMENT_TOO_LARGE',
      `Pengumuman dibatasi maksimal ${MAX_ANNOUNCEMENT_RECIPIENTS} penerima per pengiriman.`,
    );
  }

  const createdRows = await db
    .insert(eventAnnouncements)
    .values({
      eventId: access.event.id,
      sessionId: input.sessionId ?? null,
      subject: input.subject,
      message: input.message,
      audience: input.audience,
      recipientCount: recipients.length,
      createdBy: actor.id,
    })
    .returning();
  const created = createdRows[0];

  if (!created) {
    throw new Error('Gagal menyimpan pengumuman.');
  }

  let sentCount = 0;
  let failedCount = 0;

  for (const recipient of recipients) {
    const sent = await sendEventAnnouncementEmail({
      to: recipient.email,
      participantName: recipient.name,
      eventName: access.event.name,
      subject: input.subject,
      message: input.message,
    });

    if (sent) {
      sentCount += 1;
    } else {
      failedCount += 1;
    }
  }

  const updatedRows = await db
    .update(eventAnnouncements)
    .set({ sentCount, failedCount })
    .where(eq(eventAnnouncements.id, created.id))
    .returning();
  const updated = updatedRows[0] ?? { ...created, sentCount, failedCount };

  await db.insert(auditLogs).values(
    eventAuditValues({
      actorId: actor.id,
      organizationId: access.event.organizationId,
      entityType: 'event_announcement',
      entityId: created.id,
      action: 'event.announcement.send',
      afterData: {
        subject: input.subject,
        audience: input.audience,
        sessionId: input.sessionId ?? null,
        recipientCount: recipients.length,
        sentCount,
        failedCount,
      },
      request,
    }),
  );

  return toEventAnnouncement(updated, actor.name);
}
