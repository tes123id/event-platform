import type {
  PublicRegistrationForm,
  PublicRegistrationLookupRequest,
  PublicRegistrationLookupResult,
  PublicRegistrationRequest,
  PublicRegistrationResult,
  PublicRegistrationState,
  RegistrationStatus,
} from '@event-platform/shared';
import { and, eq, inArray, or, sql } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '../../db/client';
import {
  auditLogs,
  eventCustomFields,
  eventSessions,
  events,
  organizations,
  participantQrTokens,
  participants,
  registrationAnswers,
  registrations,
  sessionRsvps,
} from '../../db/schema';
import { AppError, ConflictError, NotFoundError } from '../../lib/app-error';
import { sendRegistrationStatusEmail } from '../../lib/mailer';
import { registrationWhatsAppMessage, sendWhatsAppMessage } from '../../lib/whatsapp';
import { generateQrPayload, getActiveTicketUrl } from './qr.service';
import { validateAnswers } from './registration.service';
import { toEventSession } from '../events/event.mappers';
import { eventAuditValues } from '../events/event.service';
import { getPlatformSettings } from '../admin/platform-settings.service';

type EventRow = typeof events.$inferSelect;

function normalizePhone(phone: string | null | undefined): string | null {
  if (!phone) {
    return null;
  }
  const normalized = phone.replace(/[\s-]/g, '').trim();
  return normalized.length > 0 ? normalized : null;
}

function registrationState(
  event: EventRow,
  organizationStatus: typeof organizations.$inferSelect.status,
  registeredCount: number,
  now = new Date(),
  publicRegistrationEnabled = true,
): PublicRegistrationState {
  let open = false;
  let state = 'closed';
  let message = 'Registrasi belum dibuka.';

  if (!publicRegistrationEnabled) {
    state = 'closed';
    message = 'Registrasi publik sedang ditutup sementara oleh platform.';
  } else if (organizationStatus !== 'active') {
    state = 'closed';
    message = 'Penyelenggara sedang tidak aktif.';
  } else if (event.visibility === 'private') {
    state = 'closed';
    message = 'Event ini bersifat private.';
  } else if (event.status === 'cancelled') {
    state = 'cancelled';
    message = 'Event ini telah dibatalkan.';
  } else if (event.status === 'completed') {
    state = 'completed';
    message = 'Event sudah selesai.';
  } else if (event.registrationType === 'closed') {
    state = 'closed';
    message = 'Registrasi hanya dilakukan melalui penyelenggara.';
  } else if (event.registrationOpensAt && event.registrationOpensAt.getTime() > now.getTime()) {
    state = 'not_open';
    message = 'Registrasi belum dibuka.';
  } else if (event.registrationClosesAt && event.registrationClosesAt.getTime() < now.getTime()) {
    state = 'closed';
    message = 'Periode registrasi sudah ditutup.';
  } else if (event.capacity !== null && registeredCount >= event.capacity) {
    open = true;
    state = 'waitlist';
    message = 'Kuota peserta sudah penuh. Pendaftaran akan masuk daftar tunggu.';
  } else if (event.status === 'published' || event.status === 'ongoing') {
    open = true;
    state = 'open';
    message = 'Registrasi dibuka.';
  }

  return {
    open,
    state,
    message,
    registeredCount,
    capacity: event.capacity,
    opensAt: event.registrationOpensAt?.toISOString() ?? null,
    closesAt: event.registrationClosesAt?.toISOString() ?? null,
  };
}

async function countEventRegistrations(eventId: string): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)` })
    .from(registrations)
    .where(
      and(
        eq(registrations.eventId, eventId),
        inArray(registrations.status, ['pending', 'confirmed']),
      ),
    );

  return Number(rows[0]?.count ?? 0);
}

export async function getPublicRegistrationForm(slug: string): Promise<PublicRegistrationForm> {
  const rows = await db
    .select({ event: events, organization: organizations })
    .from(events)
    .innerJoin(organizations, eq(events.organizationId, organizations.id))
    .where(
      and(
        eq(events.slug, slug),
        inArray(events.visibility, ['public', 'unlisted']),
        inArray(events.status, ['published', 'ongoing', 'completed', 'cancelled']),
        eq(organizations.status, 'active'),
      ),
    )
    .limit(1);
  const row = rows[0];

  if (!row) {
    throw new NotFoundError('Event tidak ditemukan.');
  }

  const [fields, sessionRows] = await Promise.all([
    db
      .select()
      .from(eventCustomFields)
      .where(and(eq(eventCustomFields.eventId, row.event.id), eq(eventCustomFields.isActive, true)))
      .orderBy(eventCustomFields.sortOrder),
    row.event.sessionRsvpEnabled
      ? db
          .select({
            session: eventSessions,
            rsvpCount: sql<number>`(
              select count(*) from session_rsvps
              where session_rsvps.session_id = ${sql.raw('"event_sessions"."id"')}
                and session_rsvps.status = 'reserved'
            )`,
          })
          .from(eventSessions)
          .where(
            and(eq(eventSessions.eventId, row.event.id), eq(eventSessions.status, 'scheduled')),
          )
          .orderBy(eventSessions.sortOrder, eventSessions.startsAt)
      : Promise.resolve([]),
  ]);

  const [registeredCount, platformSettings] = await Promise.all([
    countEventRegistrations(row.event.id),
    getPlatformSettings(),
  ]);

  return {
    event: {
      id: row.event.id,
      name: row.event.name,
      slug: row.event.slug,
      timezone: row.event.timezone,
      startsAt: row.event.startsAt.toISOString(),
      endsAt: row.event.endsAt.toISOString(),
      locationName: row.event.locationName,
    },
    registration: registrationState(
      row.event,
      row.organization.status,
      registeredCount,
      undefined,
      platformSettings.registrationEnabled,
    ),
    sessionRsvpEnabled: row.event.sessionRsvpEnabled,
    sessions: sessionRows.map((sessionRow) =>
      toEventSession(sessionRow.session, Number(sessionRow.rsvpCount)),
    ),
    fields: fields.map((field) => ({
      id: field.id,
      eventId: field.eventId,
      label: field.label,
      fieldKey: field.fieldKey,
      fieldType: field.fieldType,
      options: field.options,
      isRequired: field.isRequired,
      sortOrder: field.sortOrder,
      isActive: field.isActive,
      createdAt: field.createdAt.toISOString(),
      updatedAt: field.updatedAt.toISOString(),
    })),
  };
}

export async function registerPublicParticipant(
  slug: string,
  input: PublicRegistrationRequest,
  request?: Request,
): Promise<PublicRegistrationResult> {
  if (input.website && input.website.trim().length > 0) {
    throw new AppError(422, 'INVALID_SUBMISSION', 'Form tidak valid.');
  }

  const eventRows = await db
    .select({ id: events.id })
    .from(events)
    .where(and(eq(events.slug, slug), inArray(events.visibility, ['public', 'unlisted'])))
    .limit(1);
  const eventRef = eventRows[0];

  if (!eventRef) {
    throw new NotFoundError('Event tidak ditemukan.');
  }

  const answers = await validateAnswers(eventRef.id, input.answers);
  const platformSettings = await getPlatformSettings();
  const normalizedEmail = input.email.toLowerCase();
  const normalizedPhone = normalizePhone(input.phone);

  const result = await db.transaction(async (tx) => {
    const eventLockRows = await tx
      .select()
      .from(events)
      .where(eq(events.id, eventRef.id))
      .for('update');
    const event = eventLockRows[0];

    if (!event) {
      throw new NotFoundError('Event tidak ditemukan.');
    }

    const organizationRows = await tx
      .select({ status: organizations.status })
      .from(organizations)
      .where(eq(organizations.id, event.organizationId))
      .limit(1);
    const organization = organizationRows[0];

    if (!organization) {
      throw new NotFoundError('Organisasi tidak ditemukan.');
    }

    const now = new Date();
    const currentCountRows = await tx
      .select({ count: sql<number>`count(*)` })
      .from(registrations)
      .where(
        and(
          eq(registrations.eventId, event.id),
          inArray(registrations.status, ['pending', 'confirmed']),
        ),
      );
    const currentCount = Number(currentCountRows[0]?.count ?? 0);
    const state = registrationState(
      event,
      organization.status,
      currentCount,
      now,
      platformSettings.registrationEnabled,
    );

    if (!state.open) {
      const code =
        state.state === 'full'
          ? 'CAPACITY_REACHED'
          : state.state === 'not_open'
            ? 'REGISTRATION_NOT_OPEN'
            : state.state === 'cancelled'
              ? 'EVENT_CANCELLED'
              : state.state === 'completed'
                ? 'EVENT_COMPLETED'
                : 'REGISTRATION_CLOSED';

      throw new AppError(409, code, state.message);
    }

    const duplicateConditions = [eq(participants.email, normalizedEmail)];

    if (normalizedPhone) {
      duplicateConditions.push(eq(participants.phone, normalizedPhone));
    }

    const duplicateRows = await tx
      .select({ id: registrations.id })
      .from(registrations)
      .innerJoin(participants, eq(registrations.participantId, participants.id))
      .where(
        and(
          eq(registrations.eventId, event.id),
          inArray(registrations.status, ['pending', 'confirmed', 'waitlisted']),
          or(...duplicateConditions)!,
        ),
      )
      .limit(1);

    if (duplicateRows.length > 0) {
      throw new ConflictError(
        'DUPLICATE_REGISTRATION',
        'Email atau nomor telepon sudah terdaftar pada event ini.',
      );
    }

    const participantRows = await tx
      .insert(participants)
      .values({
        organizationId: event.organizationId,
        name: input.name,
        email: normalizedEmail,
        phone: normalizedPhone,
        institution: input.institution ?? null,
      })
      .returning();
    const participant = participantRows[0];

    if (!participant) {
      throw new Error('Gagal membuat peserta.');
    }

    const sequenceRows = await tx
      .update(events)
      .set({ registrationSeq: sql`${events.registrationSeq} + 1` })
      .where(eq(events.id, event.id))
      .returning({
        seq: events.registrationSeq,
        eventCode: events.eventCode,
      });
    const sequence = sequenceRows[0];

    if (!sequence) {
      throw new NotFoundError('Event tidak ditemukan.');
    }

    const registrationNumber = `${sequence.eventCode ?? 'EVT'}-${String(sequence.seq).padStart(5, '0')}`;
    const approvalMode = event.registrationApprovalMode;
    const status: RegistrationStatus =
      state.state === 'waitlist'
        ? 'waitlisted'
        : approvalMode === 'auto_confirm'
          ? 'confirmed'
          : 'pending';
    const registrationRows = await tx
      .insert(registrations)
      .values({
        eventId: event.id,
        participantId: participant.id,
        registrationNumber,
        source: 'open',
        status,
        registeredAt: now,
        confirmedAt: status === 'confirmed' ? now : null,
        consentAt: now,
        consentVersion: '1.0',
      })
      .returning();
    const registration = registrationRows[0];

    if (!registration) {
      throw new Error('Gagal membuat registrasi.');
    }

    const requestedSessionIds = [...new Set(input.sessionIds ?? [])];

    if (requestedSessionIds.length > 0 && !event.sessionRsvpEnabled) {
      throw new AppError(422, 'SESSION_RSVP_DISABLED', 'Event ini tidak mengaktifkan RSVP sesi.');
    }

    if (event.sessionRsvpEnabled && requestedSessionIds.length > 0 && status !== 'waitlisted') {
      const sessionRows = await tx
        .select()
        .from(eventSessions)
        .where(
          and(
            eq(eventSessions.eventId, event.id),
            eq(eventSessions.status, 'scheduled'),
            inArray(eventSessions.id, requestedSessionIds),
          ),
        )
        .orderBy(eventSessions.id)
        .for('update');

      if (sessionRows.length !== requestedSessionIds.length) {
        throw new AppError(
          422,
          'INVALID_SESSION_SCOPE',
          'Salah satu sesi yang dipilih tidak tersedia pada event ini.',
        );
      }

      const rsvpCountRows = await tx
        .select({
          sessionId: sessionRsvps.sessionId,
          count: sql<number>`count(*)`,
        })
        .from(sessionRsvps)
        .where(
          and(
            inArray(sessionRsvps.sessionId, requestedSessionIds),
            eq(sessionRsvps.status, 'reserved'),
          ),
        )
        .groupBy(sessionRsvps.sessionId);
      const rsvpCounts = new Map(rsvpCountRows.map((row) => [row.sessionId, Number(row.count)]));

      for (const session of sessionRows) {
        const reserved = rsvpCounts.get(session.id) ?? 0;
        if (session.capacity !== null && reserved >= session.capacity) {
          throw new ConflictError('SESSION_FULL', `Sesi ${session.name} sudah penuh.`);
        }
      }

      await tx.insert(sessionRsvps).values(
        requestedSessionIds.map((sessionId) => ({
          sessionId,
          registrationId: registration.id,
        })),
      );
    }

    if (answers.length > 0) {
      await tx.insert(registrationAnswers).values(
        answers.map((answer) => ({
          registrationId: registration.id,
          customFieldId: answer.customFieldId,
          value: answer.value,
        })),
      );
    }

    let ticketUrl: string | null = null;

    if (status === 'confirmed') {
      const qr = generateQrPayload();
      await tx.insert(participantQrTokens).values({
        registrationId: registration.id,
        tokenHash: qr.tokenHash,
        tokenEncrypted: qr.tokenEncrypted,
      });
      ticketUrl = qr.ticketUrl;
    }

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: null,
        organizationId: event.organizationId,
        entityType: 'registration',
        entityId: registration.id,
        action: 'registration.public.create',
        afterData: {
          registrationNumber,
          status,
          source: 'open',
        },
        request,
      }),
    );

    return {
      result: {
        event: {
          id: event.id,
          name: event.name,
          slug: event.slug,
          timezone: event.timezone,
        },
        registrationNumber,
        status,
        ticketUrl,
        message:
          status === 'confirmed'
            ? 'Registrasi berhasil. Tiket digital Anda sudah terbit.'
            : status === 'waitlisted'
              ? 'Kuota penuh. Registrasi Anda masuk daftar tunggu dan akan dihubungi jika slot tersedia.'
              : 'Registrasi diterima dan sedang menunggu persetujuan penyelenggara.',
      } satisfies PublicRegistrationResult,
      emailContext: {
        to: participant.email ?? normalizedEmail,
        participantName: participant.name,
        eventName: event.name,
        eventStartsAt: event.startsAt,
        timezone: event.timezone,
        registrationNumber,
        status,
        ticketUrl,
      },
    };
  });

  const statusMessage = registrationWhatsAppMessage({
    participantName: result.emailContext.participantName,
    eventName: result.emailContext.eventName,
    eventStartsAt: result.emailContext.eventStartsAt,
    timezone: result.emailContext.timezone,
    registrationNumber: result.emailContext.registrationNumber,
    status: result.emailContext.status,
    ticketUrl: result.emailContext.ticketUrl,
  });

  await Promise.all([
    sendRegistrationStatusEmail(result.emailContext),
    normalizedPhone
      ? sendWhatsAppMessage({ to: normalizedPhone, message: statusMessage })
      : Promise.resolve(false),
  ]);

  return result.result;
}

export async function lookupPublicRegistration(
  input: PublicRegistrationLookupRequest,
): Promise<PublicRegistrationLookupResult> {
  const rows = await db
    .select({
      registration: registrations,
      participant: participants,
      event: events,
    })
    .from(registrations)
    .innerJoin(participants, eq(registrations.participantId, participants.id))
    .innerJoin(events, eq(registrations.eventId, events.id))
    .where(eq(registrations.registrationNumber, input.registrationNumber))
    .limit(5);

  const contact = input.contact.trim().toLowerCase();
  const contactPhone = normalizePhone(input.contact);
  const row = rows.find((item) => {
    const emailMatches = item.participant.email?.toLowerCase() === contact;
    const phoneMatches =
      contactPhone !== null && normalizePhone(item.participant.phone) === contactPhone;
    return emailMatches || phoneMatches;
  });

  if (!row) {
    throw new NotFoundError(
      'Registrasi tidak ditemukan. Periksa nomor registrasi dan kontak yang digunakan.',
    );
  }

  return {
    registrationNumber: row.registration.registrationNumber,
    status: row.registration.status,
    event: {
      name: row.event.name,
      slug: row.event.slug,
    },
    ticketUrl:
      row.registration.status === 'confirmed'
        ? await getActiveTicketUrl(row.registration.id)
        : null,
  };
}
