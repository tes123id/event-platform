import type {
  AnnouncementChannel,
  AuthUser,
  EventAnnouncement,
  EventAnnouncementRequest,
} from '@event-platform/shared';
import { and, desc, eq, inArray, isNotNull, isNull, or } from 'drizzle-orm';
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
  announcementWhatsAppMessage,
  isWhatsAppEnabled,
  normalizeWhatsAppTarget,
  sendWhatsAppBulk,
} from '../../lib/whatsapp';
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
    channels: row.channels as AnnouncementChannel[],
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

  const channels = new Set<AnnouncementChannel>(input.channels);

  if (channels.has('whatsapp') && !(await isWhatsAppEnabled())) {
    throw new AppError(
      409,
      'WHATSAPP_NOT_AVAILABLE',
      'Notifikasi WhatsApp belum dikonfigurasi atau dinonaktifkan oleh admin platform.',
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
            participantId: participants.id,
            name: participants.name,
            email: participants.email,
            phone: participants.phone,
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
              or(isNotNull(participants.email), isNotNull(participants.phone))!,
              input.sessionId ? eq(attendances.sessionId, input.sessionId) : undefined,
            ),
          )
      : await db
          .selectDistinct({
            participantId: participants.id,
            name: participants.name,
            email: participants.email,
            phone: participants.phone,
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
              or(isNotNull(participants.email), isNotNull(participants.phone))!,
            ),
          );

  const emailRecipients = new Map<string, { name: string; email: string }>();
  const whatsappRecipients = new Map<string, { name: string; target: string }>();
  const recipientIds = new Set<string>();

  for (const row of recipientRows) {
    const email = row.email?.trim().toLowerCase();
    const whatsappTarget = normalizeWhatsAppTarget(row.phone);

    if (channels.has('email') && email) {
      emailRecipients.set(email, { name: row.name, email });
      recipientIds.add(row.participantId);
    }

    if (channels.has('whatsapp') && whatsappTarget) {
      whatsappRecipients.set(whatsappTarget, { name: row.name, target: whatsappTarget });
      recipientIds.add(row.participantId);
    }
  }

  const recipientCount = recipientIds.size;

  if (recipientCount === 0) {
    throw new AppError(
      422,
      'NO_RECIPIENTS',
      'Tidak ada peserta dengan kontak yang sesuai dengan channel dan audiens tersebut.',
    );
  }

  if (recipientCount > MAX_ANNOUNCEMENT_RECIPIENTS) {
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
      channels: input.channels,
      recipientCount,
      createdBy: actor.id,
    })
    .returning();
  const created = createdRows[0];

  if (!created) {
    throw new Error('Gagal menyimpan pengumuman.');
  }

  let sentCount = 0;
  let failedCount = 0;

  for (const recipient of emailRecipients.values()) {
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

  const whatsappResult =
    channels.has('whatsapp') && whatsappRecipients.size > 0
      ? await sendWhatsAppBulk(
          [...whatsappRecipients.values()].map((recipient) => ({
            to: recipient.target,
            message: announcementWhatsAppMessage({
              participantName: recipient.name,
              eventName: access.event.name,
              subject: input.subject,
              message: input.message,
            }),
          })),
        )
      : { sent: 0, failed: 0, skipped: 0 };

  sentCount += whatsappResult.sent;
  failedCount += whatsappResult.failed + whatsappResult.skipped;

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
        channels: input.channels,
        recipientCount,
        sentCount,
        failedCount,
      },
      request,
    }),
  );

  return toEventAnnouncement(updated, actor.name);
}
