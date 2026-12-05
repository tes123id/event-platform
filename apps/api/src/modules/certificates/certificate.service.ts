import type {
  CertificateCandidate,
  CertificateDashboard,
  EventCertificate,
  EventCertificateSettings,
  IssueCertificatesResult,
  PublicCertificate,
} from '@event-platform/shared';
import { and, eq, isNull, ne } from 'drizzle-orm';
import type { Request } from 'express';
import { env } from '../../config/env';
import { db } from '../../db/client';
import {
  attendances,
  auditLogs,
  eventCertificates,
  eventSessions,
  eventSettings,
  participants,
  registrations,
} from '../../db/schema';
import { ConflictError, NotFoundError } from '../../lib/app-error';
import { generateOpaqueToken } from '../../lib/crypto';
import { logger } from '../../lib/logger';
import { sendCertificateIssuedEmail } from '../../lib/mailer';
import { certificateWhatsAppMessage, sendWhatsAppMessage } from '../../lib/whatsapp';
import {
  eventAuditValues,
  ensureOrganizationActive,
  type EventAccess,
} from '../events/event.service';

const DEFAULT_CERTIFICATE_SETTINGS: EventCertificateSettings = {
  enabled: false,
  title: 'Sertifikat Partisipasi',
  signatoryName: '',
  signatoryRole: '',
  requirement: 'any_attendance',
};

type CertificateRow = typeof eventCertificates.$inferSelect;

function toEventCertificate(
  row: CertificateRow,
  registrationNumber: string,
  participantEmail: string | null,
): EventCertificate {
  return {
    id: row.id,
    registrationId: row.registrationId,
    code: row.code,
    participantName: row.participantName,
    participantEmail,
    registrationNumber,
    title: row.title,
    issuedAt: row.issuedAt.toISOString(),
    revokedAt: row.revokedAt?.toISOString() ?? null,
    revocationReason: row.revocationReason,
  };
}

function parseCertificateSettings(raw: unknown): EventCertificateSettings {
  const value =
    raw && typeof raw === 'object' ? (raw as Partial<EventCertificateSettings>) : undefined;

  return {
    enabled: value?.enabled === true,
    title:
      typeof value?.title === 'string' && value.title.trim().length > 0
        ? value.title
        : DEFAULT_CERTIFICATE_SETTINGS.title,
    signatoryName: typeof value?.signatoryName === 'string' ? value.signatoryName : '',
    signatoryRole: typeof value?.signatoryRole === 'string' ? value.signatoryRole : '',
    requirement:
      value?.requirement === 'all_required_sessions' ? 'all_required_sessions' : 'any_attendance',
  };
}

export async function getCertificateSettings(eventId: string): Promise<EventCertificateSettings> {
  const rows = await db
    .select({ settings: eventSettings.settings })
    .from(eventSettings)
    .where(eq(eventSettings.eventId, eventId))
    .limit(1);

  return parseCertificateSettings(rows[0]?.settings.certificate);
}

export async function updateCertificateSettings(
  actorId: string,
  access: EventAccess,
  input: EventCertificateSettings,
  request?: Request,
): Promise<EventCertificateSettings> {
  ensureOrganizationActive(access.organization.status);
  const before = await getCertificateSettings(access.event.id);
  const rows = await db
    .select({ settings: eventSettings.settings })
    .from(eventSettings)
    .where(eq(eventSettings.eventId, access.event.id))
    .limit(1);
  const existing = rows[0]?.settings ?? {};
  const nextSettings = {
    ...existing,
    certificate: input,
  };

  await db.transaction(async (tx) => {
    await tx
      .insert(eventSettings)
      .values({
        eventId: access.event.id,
        settings: nextSettings,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: eventSettings.eventId,
        set: { settings: nextSettings, updatedAt: new Date() },
      });

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId,
        organizationId: access.event.organizationId,
        entityType: 'event',
        entityId: access.event.id,
        action: 'event.certificate_settings.update',
        beforeData: { certificate: before },
        afterData: { certificate: input },
        request,
      }),
    );
  });

  return input;
}

export async function getCertificateDashboard(access: EventAccess): Promise<CertificateDashboard> {
  const eventId = access.event.id;
  const settings = await getCertificateSettings(eventId);

  const requiredSessionRows = await db
    .select({ id: eventSessions.id })
    .from(eventSessions)
    .where(
      and(
        eq(eventSessions.eventId, eventId),
        eq(eventSessions.isRequired, true),
        ne(eventSessions.status, 'archived'),
      ),
    );
  const requiredSessionIds = requiredSessionRows.map((session) => session.id);

  const [registrationRows, attendanceRows, certificateRows] = await Promise.all([
    db
      .select({
        registration: registrations,
        participant: participants,
      })
      .from(registrations)
      .innerJoin(participants, eq(registrations.participantId, participants.id))
      .where(and(eq(registrations.eventId, eventId), eq(registrations.status, 'confirmed')))
      .orderBy(participants.name),
    db
      .selectDistinct({
        registrationId: attendances.registrationId,
        sessionId: attendances.sessionId,
      })
      .from(attendances)
      .innerJoin(eventSessions, eq(attendances.sessionId, eventSessions.id))
      .where(and(eq(eventSessions.eventId, eventId), isNull(attendances.revokedAt))),
    db.select().from(eventCertificates).where(eq(eventCertificates.eventId, eventId)),
  ]);

  const attendedByRegistration = new Map<string, Set<string>>();
  for (const attendance of attendanceRows) {
    const sessions = attendedByRegistration.get(attendance.registrationId) ?? new Set<string>();
    sessions.add(attendance.sessionId);
    attendedByRegistration.set(attendance.registrationId, sessions);
  }

  const certificateByRegistration = new Map(
    certificateRows.map((certificate) => [certificate.registrationId, certificate]),
  );

  const candidates: CertificateCandidate[] = registrationRows.map(
    ({ registration, participant }) => {
      const attended = attendedByRegistration.get(registration.id) ?? new Set<string>();
      const eligible =
        requiredSessionIds.length > 0
          ? requiredSessionIds.every((sessionId) => attended.has(sessionId))
          : attended.size > 0;
      const certificate = certificateByRegistration.get(registration.id);

      return {
        registrationId: registration.id,
        participantName: participant.name,
        participantEmail: participant.email,
        participantPhone: participant.phone,
        registrationNumber: registration.registrationNumber,
        attendedSessions: attended.size,
        requiredSessions: requiredSessionIds.length,
        eligible,
        certificate: certificate
          ? toEventCertificate(certificate, registration.registrationNumber, participant.email)
          : null,
      };
    },
  );

  return {
    settings,
    candidates,
    summary: {
      confirmed: candidates.length,
      eligible: candidates.filter((candidate) => candidate.eligible).length,
      issued: certificateRows.length,
      revoked: certificateRows.filter((certificate) => certificate.revokedAt !== null).length,
    },
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === '23505'
  );
}

export async function issueCertificates(
  actorId: string,
  access: EventAccess,
  registrationIds: string[],
  request?: Request,
): Promise<IssueCertificatesResult> {
  ensureOrganizationActive(access.organization.status);
  const settings = await getCertificateSettings(access.event.id);

  if (!settings.enabled) {
    throw new ConflictError(
      'CERTIFICATE_DISABLED',
      'Sertifikat event belum diaktifkan pada pengaturan.',
    );
  }

  const dashboard = await getCertificateDashboard(access);
  const requestedIds = new Set(registrationIds);
  const candidates = dashboard.candidates.filter((candidate) =>
    requestedIds.has(candidate.registrationId),
  );
  let issued = 0;
  let skipped = 0;
  let failed = 0;

  for (const candidate of candidates) {
    if (!candidate.eligible || candidate.certificate) {
      skipped += 1;
      continue;
    }

    const code = generateOpaqueToken();

    try {
      await db.transaction(async (tx) => {
        await tx.insert(eventCertificates).values({
          eventId: access.event.id,
          registrationId: candidate.registrationId,
          code,
          participantName: candidate.participantName,
          eventName: access.event.name,
          eventStartsAt: access.event.startsAt,
          eventTimezone: access.event.timezone,
          organizationName: access.organization.name,
          title: settings.title,
          signatoryName: settings.signatoryName,
          signatoryRole: settings.signatoryRole,
          issuedBy: actorId,
        });

        await tx.insert(auditLogs).values(
          eventAuditValues({
            actorId,
            organizationId: access.event.organizationId,
            entityType: 'event_certificate',
            entityId: candidate.registrationId,
            action: 'event.certificate.issue',
            afterData: {
              registrationId: candidate.registrationId,
              code,
              title: settings.title,
            },
            request,
          }),
        );
      });

      issued += 1;

      const certificateUrl = `${env.APP_URL}/certificates/${code}`;
      await Promise.all([
        candidate.participantEmail
          ? sendCertificateIssuedEmail({
              to: candidate.participantEmail,
              participantName: candidate.participantName,
              eventName: access.event.name,
              certificateTitle: settings.title,
              certificateUrl,
            })
          : Promise.resolve(false),
        candidate.participantPhone
          ? sendWhatsAppMessage({
              to: candidate.participantPhone,
              message: certificateWhatsAppMessage({
                participantName: candidate.participantName,
                eventName: access.event.name,
                certificateTitle: settings.title,
                certificateUrl,
              }),
            })
          : Promise.resolve(false),
      ]);
    } catch (error) {
      if (isUniqueViolation(error)) {
        skipped += 1;
      } else {
        failed += 1;
        logger.error(
          { err: error, registrationId: candidate.registrationId },
          'certificate_issue_failed',
        );
      }
    }
  }

  return {
    requested: requestedIds.size,
    issued,
    skipped,
    failed,
  };
}

export async function revokeCertificate(
  actorId: string,
  access: EventAccess,
  certificateId: string,
  reason: string,
  request?: Request,
): Promise<EventCertificate> {
  ensureOrganizationActive(access.organization.status);
  const rows = await db
    .select({
      certificate: eventCertificates,
      registrationNumber: registrations.registrationNumber,
      participantEmail: participants.email,
    })
    .from(eventCertificates)
    .innerJoin(registrations, eq(eventCertificates.registrationId, registrations.id))
    .innerJoin(participants, eq(registrations.participantId, participants.id))
    .where(
      and(eq(eventCertificates.id, certificateId), eq(eventCertificates.eventId, access.event.id)),
    )
    .limit(1);
  const row = rows[0];

  if (!row) {
    throw new NotFoundError('Sertifikat tidak ditemukan.');
  }
  if (row.certificate.revokedAt) {
    throw new ConflictError('CERTIFICATE_REVOKED', 'Sertifikat sudah dicabut.');
  }

  const updatedRows = await db.transaction(async (tx) => {
    const updated = await tx
      .update(eventCertificates)
      .set({
        revokedAt: new Date(),
        revokedBy: actorId,
        revocationReason: reason,
      })
      .where(eq(eventCertificates.id, certificateId))
      .returning();

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId,
        organizationId: access.event.organizationId,
        entityType: 'event_certificate',
        entityId: certificateId,
        action: 'event.certificate.revoke',
        beforeData: { status: 'valid' },
        afterData: { status: 'revoked', reason },
        request,
      }),
    );

    return updated;
  });

  const updated = updatedRows[0];
  if (!updated) {
    throw new NotFoundError('Sertifikat tidak ditemukan.');
  }

  return toEventCertificate(updated, row.registrationNumber, row.participantEmail);
}

export async function getPublicCertificate(code: string): Promise<PublicCertificate> {
  const rows = await db
    .select()
    .from(eventCertificates)
    .where(eq(eventCertificates.code, code))
    .limit(1);
  const certificate = rows[0];

  if (!certificate) {
    throw new NotFoundError('Sertifikat tidak ditemukan.');
  }

  return {
    code: certificate.code,
    participantName: certificate.participantName,
    eventName: certificate.eventName,
    eventStartsAt: certificate.eventStartsAt.toISOString(),
    eventTimezone: certificate.eventTimezone,
    organizationName: certificate.organizationName,
    title: certificate.title,
    signatoryName: certificate.signatoryName,
    signatoryRole: certificate.signatoryRole,
    issuedAt: certificate.issuedAt.toISOString(),
    status: certificate.revokedAt ? 'revoked' : 'valid',
    revokedAt: certificate.revokedAt?.toISOString() ?? null,
    revocationReason: certificate.revocationReason,
  };
}
