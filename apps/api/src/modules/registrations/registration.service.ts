import type {
  AuthUser,
  BulkRegistrationResult,
  EventCustomField,
  ManualParticipantRequest,
  ParticipantQrBatchItem,
  RegistrationAnswer,
  RegistrationDetail,
  RegistrationRow,
  RegistrationStatus,
  UpdateParticipantRequest,
} from '@event-platform/shared';
import { and, asc, desc, eq, ilike, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '../../db/client';
import {
  attendances,
  auditLogs,
  eventCustomFields,
  eventSessions,
  events,
  participantQrTokens,
  participants,
  registrationAnswers,
  registrations,
  sessionRsvps,
} from '../../db/schema';
import { AppError, ConflictError, NotFoundError } from '../../lib/app-error';
import { logger } from '../../lib/logger';
import { sendRegistrationStatusEmail } from '../../lib/mailer';
import { registrationWhatsAppMessage, sendWhatsAppMessage } from '../../lib/whatsapp';
import { ensureEventWritable, eventAuditValues, type EventAccess } from '../events/event.service';
import { generateQrPayload, getActiveTicketUrl, getRegistrationQr } from './qr.service';

type RegistrationRowDb = typeof registrations.$inferSelect;
type ParticipantRow = typeof participants.$inferSelect;

export interface RegistrationListQuery {
  status?: RegistrationStatus;
  search?: string;
  page: number;
  limit: number;
}

export interface AnswerInput {
  customFieldId: string;
  value: unknown;
}

function normalizePhone(phone: string | undefined): string | undefined {
  if (!phone) {
    return undefined;
  }

  const normalized = phone.replace(/[\s-]/g, '').trim();
  return normalized.length > 0 ? normalized : undefined;
}

function isEmptyAnswer(value: unknown): boolean {
  if (value === null || value === undefined) {
    return true;
  }
  if (typeof value === 'string') {
    return value.trim().length === 0;
  }
  if (Array.isArray(value)) {
    return value.length === 0;
  }
  return false;
}

function toRegistrationRow(
  registration: RegistrationRowDb,
  participant: ParticipantRow,
  qrTokenId: string | null,
): RegistrationRow {
  return {
    id: registration.id,
    eventId: registration.eventId,
    participantId: participant.id,
    registrationNumber: registration.registrationNumber,
    participantName: participant.name,
    participantEmail: participant.email,
    participantPhone: participant.phone,
    participantInstitution: participant.institution,
    source: registration.source,
    status: registration.status,
    registeredAt: registration.registeredAt.toISOString(),
    confirmedAt: registration.confirmedAt?.toISOString() ?? null,
    cancelledAt: registration.cancelledAt?.toISOString() ?? null,
    cancelReason: registration.cancelReason,
    rejectionReason: registration.rejectionReason,
    qrActive: Boolean(qrTokenId),
  };
}

async function findRegistration(
  eventId: string,
  registrationId: string,
): Promise<{ registration: RegistrationRowDb; participant: ParticipantRow }> {
  const rows = await db
    .select({ registration: registrations, participant: participants })
    .from(registrations)
    .innerJoin(participants, eq(registrations.participantId, participants.id))
    .where(and(eq(registrations.id, registrationId), eq(registrations.eventId, eventId)))
    .limit(1);
  const row = rows[0];

  if (!row) {
    throw new NotFoundError('Registrasi tidak ditemukan.');
  }

  return row;
}

export async function notifyRegistrationStatus(
  access: EventAccess,
  detail: RegistrationDetail,
): Promise<void> {
  if (!detail.participantEmail && !detail.participantPhone) {
    return;
  }

  const ticketUrl = detail.status === 'confirmed' ? await getActiveTicketUrl(detail.id) : null;
  const reason = detail.rejectionReason ?? detail.cancelReason;
  const whatsappMessage = registrationWhatsAppMessage({
    participantName: detail.participantName,
    eventName: access.event.name,
    eventStartsAt: access.event.startsAt,
    timezone: access.event.timezone,
    registrationNumber: detail.registrationNumber,
    status: detail.status,
    ticketUrl,
    reason,
  });

  await Promise.all([
    detail.participantEmail
      ? sendRegistrationStatusEmail({
          to: detail.participantEmail,
          participantName: detail.participantName,
          eventName: access.event.name,
          eventStartsAt: access.event.startsAt,
          timezone: access.event.timezone,
          registrationNumber: detail.registrationNumber,
          status: detail.status,
          ticketUrl,
          reason,
        })
      : Promise.resolve(false),
    detail.participantPhone
      ? sendWhatsAppMessage({ to: detail.participantPhone, message: whatsappMessage })
      : Promise.resolve(false),
  ]);
}

async function promoteWaitlistedRegistration(
  access: EventAccess,
  request?: Request,
): Promise<void> {
  if (access.event.capacity === null) {
    return;
  }

  const promotedId = await db.transaction(async (tx) => {
    const eventRows = await tx
      .select()
      .from(events)
      .where(eq(events.id, access.event.id))
      .for('update');
    const event = eventRows[0];

    if (!event || event.capacity === null) {
      return null;
    }

    const countRows = await tx
      .select({ count: sql<number>`count(*)` })
      .from(registrations)
      .where(
        and(
          eq(registrations.eventId, event.id),
          inArray(registrations.status, ['pending', 'confirmed']),
        ),
      );

    if (Number(countRows[0]?.count ?? 0) >= event.capacity) {
      return null;
    }

    const waitingRows = await tx
      .select({ registration: registrations })
      .from(registrations)
      .where(and(eq(registrations.eventId, event.id), eq(registrations.status, 'waitlisted')))
      .orderBy(asc(registrations.registeredAt))
      .limit(1);
    const waiting = waitingRows[0]?.registration;

    if (!waiting) {
      return null;
    }

    const now = new Date();
    const nextStatus = event.registrationApprovalMode === 'auto_confirm' ? 'confirmed' : 'pending';

    await tx
      .update(registrations)
      .set({
        status: nextStatus,
        confirmedAt: nextStatus === 'confirmed' ? now : null,
        updatedAt: now,
      })
      .where(eq(registrations.id, waiting.id));

    if (nextStatus === 'confirmed') {
      await tx.insert(participantQrTokens).values(insertQrValues(waiting.id));
    }

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: null,
        organizationId: access.event.organizationId,
        entityType: 'registration',
        entityId: waiting.id,
        action: 'registration.waitlist.promote',
        beforeData: { status: 'waitlisted' },
        afterData: { status: nextStatus },
        request,
      }),
    );

    return waiting.id;
  });

  if (!promotedId) {
    return;
  }

  const detail = await getRegistrationDetail(access.event.id, promotedId);
  await notifyRegistrationStatus(access, detail);
}

export async function listEventRegistrations(eventId: string, query: RegistrationListQuery) {
  const conditions = [eq(registrations.eventId, eventId)];

  if (query.status) {
    conditions.push(eq(registrations.status, query.status));
  }

  if (query.search) {
    const pattern = `%${query.search}%`;
    conditions.push(
      or(
        ilike(participants.name, pattern),
        sql`${participants.email}::text ILIKE ${pattern}`,
        ilike(registrations.registrationNumber, pattern),
      )!,
    );
  }

  const where = and(...conditions);
  const offset = (query.page - 1) * query.limit;

  const [rows, totalRows] = await Promise.all([
    db
      .select({
        registration: registrations,
        participant: participants,
        qrTokenId: participantQrTokens.id,
      })
      .from(registrations)
      .innerJoin(participants, eq(registrations.participantId, participants.id))
      .leftJoin(
        participantQrTokens,
        and(
          eq(participantQrTokens.registrationId, registrations.id),
          isNull(participantQrTokens.revokedAt),
        ),
      )
      .where(where)
      .orderBy(desc(registrations.registeredAt))
      .limit(query.limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)` })
      .from(registrations)
      .innerJoin(participants, eq(registrations.participantId, participants.id))
      .where(where),
  ]);

  const total = Number(totalRows[0]?.count ?? 0);

  return {
    items: rows.map((row) => toRegistrationRow(row.registration, row.participant, row.qrTokenId)),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getRegistrationDetail(
  eventId: string,
  registrationId: string,
): Promise<RegistrationDetail> {
  const { registration, participant } = await findRegistration(eventId, registrationId);
  const qrRows = await db
    .select({ id: participantQrTokens.id })
    .from(participantQrTokens)
    .where(
      and(
        eq(participantQrTokens.registrationId, registration.id),
        isNull(participantQrTokens.revokedAt),
      ),
    )
    .limit(1);

  const answersRows = await db
    .select({
      customFieldId: registrationAnswers.customFieldId,
      fieldKey: eventCustomFields.fieldKey,
      label: eventCustomFields.label,
      fieldType: eventCustomFields.fieldType,
      value: registrationAnswers.value,
    })
    .from(registrationAnswers)
    .innerJoin(eventCustomFields, eq(registrationAnswers.customFieldId, eventCustomFields.id))
    .where(eq(registrationAnswers.registrationId, registration.id));

  const attendanceRows = await db
    .select({
      id: attendances.id,
      sessionId: attendances.sessionId,
      sessionName: eventSessions.name,
      checkedInAt: attendances.checkedInAt,
      method: attendances.method,
    })
    .from(attendances)
    .innerJoin(eventSessions, eq(attendances.sessionId, eventSessions.id))
    .where(and(eq(attendances.registrationId, registration.id), isNull(attendances.revokedAt)))
    .orderBy(desc(attendances.checkedInAt));

  return {
    ...toRegistrationRow(registration, participant, qrRows[0]?.id ?? null),
    answers: answersRows as RegistrationAnswer[],
    attendanceHistory: attendanceRows.map((row) => ({
      id: row.id,
      sessionId: row.sessionId,
      sessionName: row.sessionName,
      checkedInAt: row.checkedInAt.toISOString(),
      method: row.method,
    })),
  };
}

export async function validateAnswers(
  eventId: string,
  answers: AnswerInput[] | undefined,
): Promise<AnswerInput[]> {
  const fields = await db
    .select()
    .from(eventCustomFields)
    .where(and(eq(eventCustomFields.eventId, eventId), eq(eventCustomFields.isActive, true)));
  const fieldById = new Map<string, EventCustomField>(
    fields.map((field) => [
      field.id,
      {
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
      },
    ]),
  );
  const answerMap = new Map<string, unknown>();

  for (const answer of answers ?? []) {
    const field = fieldById.get(answer.customFieldId);

    if (!field) {
      throw new AppError(422, 'INVALID_CUSTOM_FIELD', 'Custom field tidak valid untuk event ini.');
    }

    if (
      (field.fieldType === 'select' || field.fieldType === 'radio') &&
      answer.value !== null &&
      answer.value !== undefined &&
      !field.options.includes(String(answer.value))
    ) {
      throw new AppError(422, 'INVALID_FIELD_OPTION', `Opsi ${field.label} tidak valid.`);
    }

    answerMap.set(field.id, answer.value);
  }

  for (const field of fieldById.values()) {
    if (field.isRequired && isEmptyAnswer(answerMap.get(field.id))) {
      throw new AppError(422, 'REQUIRED_FIELD', `Field ${field.label} wajib diisi.`);
    }
  }

  return [...answerMap.entries()].map(([customFieldId, value]) => ({
    customFieldId,
    value,
  }));
}

async function assertNoDuplicateRegistration(
  eventId: string,
  email: string | undefined,
  phone: string | undefined,
  excludeRegistrationId?: string,
): Promise<void> {
  const matches = [];

  if (email) {
    matches.push(eq(participants.email, email));
  }
  if (phone) {
    matches.push(eq(participants.phone, phone));
  }

  if (matches.length === 0) {
    return;
  }

  const conditions = [
    eq(registrations.eventId, eventId),
    inArray(registrations.status, ['pending', 'confirmed']),
    or(...matches)!,
  ];

  if (excludeRegistrationId) {
    conditions.push(ne(registrations.id, excludeRegistrationId));
  }

  const rows = await db
    .select({ id: registrations.id })
    .from(registrations)
    .innerJoin(participants, eq(registrations.participantId, participants.id))
    .where(and(...conditions))
    .limit(1);

  if (rows.length > 0) {
    throw new ConflictError(
      'DUPLICATE_REGISTRATION',
      'Peserta dengan email/nomor telepon tersebut sudah terdaftar pada event ini.',
    );
  }
}

async function assertCapacityForEvent(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  eventId: string,
  additional: number,
): Promise<void> {
  const eventRows = await tx
    .select({ capacity: events.capacity })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  const event = eventRows[0];

  if (!event || event.capacity === null) {
    return;
  }

  const countRows = await tx
    .select({ count: sql<number>`count(*)` })
    .from(registrations)
    .where(
      and(
        eq(registrations.eventId, eventId),
        inArray(registrations.status, ['pending', 'confirmed']),
      ),
    );
  const currentCount = Number(countRows[0]?.count ?? 0);

  if (currentCount + additional > event.capacity) {
    throw new ConflictError(
      'CAPACITY_REACHED',
      'Kuota peserta event sudah penuh atau tidak mencukupi.',
    );
  }
}

async function nextRegistrationNumber(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  eventId: string,
): Promise<string> {
  const rows = await tx
    .update(events)
    .set({ registrationSeq: sql`${events.registrationSeq} + 1` })
    .where(eq(events.id, eventId))
    .returning({
      seq: events.registrationSeq,
      eventCode: events.eventCode,
    });
  const row = rows[0];

  if (!row) {
    throw new NotFoundError('Event tidak ditemukan.');
  }

  return `${row.eventCode ?? 'EVT'}-${String(row.seq).padStart(5, '0')}`;
}

function insertQrValues(registrationId: string) {
  const qr = generateQrPayload();

  return {
    registrationId,
    tokenHash: qr.tokenHash,
    tokenEncrypted: qr.tokenEncrypted,
  };
}

export async function createManualRegistration(
  actor: AuthUser,
  access: EventAccess,
  input: ManualParticipantRequest,
  request?: Request,
): Promise<RegistrationDetail> {
  ensureEventWritable(access);

  if (access.event.status === 'completed') {
    throw new AppError(
      403,
      'EVENT_COMPLETED',
      'Event sudah selesai dan tidak menerima peserta baru.',
    );
  }

  const normalizedEmail = input.email?.toLowerCase();
  const normalizedPhone = normalizePhone(input.phone);
  await assertNoDuplicateRegistration(access.event.id, normalizedEmail, normalizedPhone);

  const answers = await validateAnswers(access.event.id, input.answers);
  const created = await db.transaction(async (tx) => {
    await tx
      .select({ id: events.id })
      .from(events)
      .where(eq(events.id, access.event.id))
      .for('update');
    await assertCapacityForEvent(tx, access.event.id, 1);

    const participantRows = await tx
      .insert(participants)
      .values({
        organizationId: access.event.organizationId,
        name: input.name,
        email: normalizedEmail ?? null,
        phone: normalizedPhone ?? null,
        institution: input.institution ?? null,
        createdBy: actor.id,
      })
      .returning();
    const participant = participantRows[0];

    if (!participant) {
      throw new Error('Gagal membuat peserta.');
    }

    const registrationNumber = await nextRegistrationNumber(tx, access.event.id);
    const now = new Date();
    const registrationRows = await tx
      .insert(registrations)
      .values({
        eventId: access.event.id,
        participantId: participant.id,
        registrationNumber,
        source: 'manual',
        status: input.status,
        registeredAt: now,
        confirmedAt: input.status === 'confirmed' ? now : null,
        confirmedBy: input.status === 'confirmed' ? actor.id : null,
        createdBy: actor.id,
      })
      .returning();
    const registration = registrationRows[0];

    if (!registration) {
      throw new Error('Gagal membuat registrasi.');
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

    if (input.status === 'confirmed') {
      await tx.insert(participantQrTokens).values(insertQrValues(registration.id));
    }

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'registration',
        entityId: registration.id,
        action: 'registration.create',
        afterData: {
          registrationNumber,
          status: registration.status,
          source: 'manual',
          sendTicket: input.sendTicket,
        },
        request,
      }),
    );

    return registration;
  });

  const detail = await getRegistrationDetail(access.event.id, created.id);
  if (input.sendTicket) {
    await notifyRegistrationStatus(access, detail);
  }
  return detail;
}

export async function approveRegistration(
  actor: AuthUser,
  access: EventAccess,
  registrationId: string,
  request?: Request,
): Promise<RegistrationDetail> {
  ensureEventWritable(access);
  const { registration } = await findRegistration(access.event.id, registrationId);

  if (registration.status !== 'pending') {
    throw new ConflictError(
      'REGISTRATION_NOT_PENDING',
      'Hanya registrasi pending yang dapat disetujui.',
    );
  }

  await db.transaction(async (tx) => {
    await tx
      .update(registrations)
      .set({
        status: 'confirmed',
        confirmedAt: new Date(),
        confirmedBy: actor.id,
        updatedAt: new Date(),
      })
      .where(eq(registrations.id, registration.id));

    await tx
      .update(participantQrTokens)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(participantQrTokens.registrationId, registration.id),
          isNull(participantQrTokens.revokedAt),
        ),
      );

    await tx.insert(participantQrTokens).values(insertQrValues(registration.id));

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'registration',
        entityId: registration.id,
        action: 'registration.approve',
        beforeData: { status: 'pending' },
        afterData: { status: 'confirmed' },
        request,
      }),
    );
  });

  const detail = await getRegistrationDetail(access.event.id, registration.id);
  await notifyRegistrationStatus(access, detail);
  return detail;
}

export async function rejectRegistration(
  actor: AuthUser,
  access: EventAccess,
  registrationId: string,
  reason: string,
  request?: Request,
): Promise<RegistrationDetail> {
  ensureEventWritable(access);
  const { registration } = await findRegistration(access.event.id, registrationId);

  if (registration.status !== 'pending') {
    throw new ConflictError(
      'REGISTRATION_NOT_PENDING',
      'Hanya registrasi pending yang dapat ditolak.',
    );
  }

  await db.transaction(async (tx) => {
    await tx
      .update(registrations)
      .set({
        status: 'rejected',
        rejectionReason: reason,
        updatedAt: new Date(),
      })
      .where(eq(registrations.id, registration.id));

    await tx
      .update(participantQrTokens)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(participantQrTokens.registrationId, registration.id),
          isNull(participantQrTokens.revokedAt),
        ),
      );

    await tx
      .update(sessionRsvps)
      .set({ status: 'cancelled', cancelledAt: new Date() })
      .where(
        and(eq(sessionRsvps.registrationId, registration.id), eq(sessionRsvps.status, 'reserved')),
      );

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'registration',
        entityId: registration.id,
        action: 'registration.reject',
        beforeData: { status: 'pending' },
        afterData: { status: 'rejected', reason },
        request,
      }),
    );
  });

  const detail = await getRegistrationDetail(access.event.id, registration.id);
  await notifyRegistrationStatus(access, detail);
  await promoteWaitlistedRegistration(access, request);
  return detail;
}

export async function cancelRegistration(
  actor: AuthUser,
  access: EventAccess,
  registrationId: string,
  reason: string,
  request?: Request,
): Promise<RegistrationDetail> {
  ensureEventWritable(access);
  const { registration } = await findRegistration(access.event.id, registrationId);

  if (registration.status !== 'pending' && registration.status !== 'confirmed') {
    throw new ConflictError(
      'REGISTRATION_NOT_CANCELLABLE',
      'Registrasi ini tidak dapat dibatalkan.',
    );
  }

  await db.transaction(async (tx) => {
    await tx
      .update(registrations)
      .set({
        status: 'cancelled',
        cancelledAt: new Date(),
        cancelledBy: actor.id,
        cancelReason: reason,
        updatedAt: new Date(),
      })
      .where(eq(registrations.id, registration.id));

    await tx
      .update(participantQrTokens)
      .set({ revokedAt: new Date(), revokedBy: actor.id })
      .where(
        and(
          eq(participantQrTokens.registrationId, registration.id),
          isNull(participantQrTokens.revokedAt),
        ),
      );

    await tx
      .update(sessionRsvps)
      .set({ status: 'cancelled', cancelledAt: new Date() })
      .where(
        and(eq(sessionRsvps.registrationId, registration.id), eq(sessionRsvps.status, 'reserved')),
      );

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'registration',
        entityId: registration.id,
        action: 'registration.cancel',
        beforeData: { status: registration.status },
        afterData: { status: 'cancelled', reason },
        request,
      }),
    );
  });

  const detail = await getRegistrationDetail(access.event.id, registration.id);
  await notifyRegistrationStatus(access, detail);
  await promoteWaitlistedRegistration(access, request);
  return detail;
}

async function processBulkRegistrationAction(
  registrationIds: string[],
  action: (registrationId: string) => Promise<unknown>,
): Promise<BulkRegistrationResult> {
  const uniqueIds = [...new Set(registrationIds)];
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (const registrationId of uniqueIds) {
    try {
      await action(registrationId);
      updated += 1;
    } catch (error) {
      if (error instanceof ConflictError || error instanceof NotFoundError) {
        skipped += 1;
      } else {
        failed += 1;
        logger.error({ err: error, registrationId }, 'bulk_registration_action_failed');
      }
    }
  }

  return {
    requested: uniqueIds.length,
    updated,
    skipped,
    failed,
  };
}

export async function bulkApproveRegistrations(
  actor: AuthUser,
  access: EventAccess,
  registrationIds: string[],
  request?: Request,
): Promise<BulkRegistrationResult> {
  ensureEventWritable(access);

  return processBulkRegistrationAction(registrationIds, (registrationId) =>
    approveRegistration(actor, access, registrationId, request),
  );
}

export async function bulkRejectRegistrations(
  actor: AuthUser,
  access: EventAccess,
  registrationIds: string[],
  reason: string,
  request?: Request,
): Promise<BulkRegistrationResult> {
  ensureEventWritable(access);

  return processBulkRegistrationAction(registrationIds, (registrationId) =>
    rejectRegistration(actor, access, registrationId, reason, request),
  );
}

export async function reissueRegistrationQr(
  actor: AuthUser,
  access: EventAccess,
  registrationId: string,
  request?: Request,
) {
  ensureEventWritable(access);
  const { registration } = await findRegistration(access.event.id, registrationId);

  if (registration.status !== 'confirmed') {
    throw new ConflictError(
      'REGISTRATION_NOT_CONFIRMED',
      'QR hanya dapat diterbitkan untuk registrasi confirmed.',
    );
  }

  await db.transaction(async (tx) => {
    await tx
      .update(participantQrTokens)
      .set({ revokedAt: new Date(), revokedBy: actor.id })
      .where(
        and(
          eq(participantQrTokens.registrationId, registration.id),
          isNull(participantQrTokens.revokedAt),
        ),
      );

    await tx.insert(participantQrTokens).values(insertQrValues(registration.id));

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'registration',
        entityId: registration.id,
        action: 'registration.qr.reissue',
        afterData: { registrationId: registration.id },
        request,
      }),
    );
  });

  const detail = await getRegistrationDetail(access.event.id, registration.id);
  await notifyRegistrationStatus(access, detail);
  return getRegistrationQr(registration.id);
}

export async function updateRegistrationParticipant(
  actor: AuthUser,
  access: EventAccess,
  registrationId: string,
  input: UpdateParticipantRequest,
  request?: Request,
): Promise<RegistrationDetail> {
  ensureEventWritable(access);
  const { registration, participant } = await findRegistration(access.event.id, registrationId);

  const email = input.email === undefined ? participant.email : input.email;
  const phone =
    input.phone === undefined ? participant.phone : normalizePhone(input.phone ?? undefined);

  await assertNoDuplicateRegistration(
    access.event.id,
    email ?? undefined,
    phone ?? undefined,
    registration.id,
  );

  const update: Partial<ParticipantRow> = { updatedAt: new Date() };
  if (input.name !== undefined) update.name = input.name;
  if (input.email !== undefined) update.email = input.email;
  if (input.phone !== undefined) update.phone = phone ?? null;
  if (input.institution !== undefined) update.institution = input.institution;

  await db.transaction(async (tx) => {
    await tx.update(participants).set(update).where(eq(participants.id, participant.id));

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'participant',
        entityId: participant.id,
        action: 'participant.update',
        beforeData: {
          name: participant.name,
          email: participant.email,
          phone: participant.phone,
        },
        afterData: {
          name: input.name ?? participant.name,
          email: input.email ?? participant.email,
          phone: phone ?? participant.phone,
        },
        request,
      }),
    );
  });

  return getRegistrationDetail(access.event.id, registration.id);
}

export async function listParticipantsForEvent(eventId: string, query: RegistrationListQuery) {
  return listEventRegistrations(eventId, query);
}

export async function registrationQrImage(eventId: string, registrationId: string) {
  await findRegistration(eventId, registrationId);
  return getRegistrationQr(registrationId);
}

export async function listParticipantQrBatch(eventId: string): Promise<ParticipantQrBatchItem[]> {
  const rows = await db
    .select({
      registrationId: registrations.id,
      participantName: participants.name,
      registrationNumber: registrations.registrationNumber,
    })
    .from(registrations)
    .innerJoin(participants, eq(registrations.participantId, participants.id))
    .where(
      and(
        eq(registrations.eventId, eventId),
        eq(registrations.status, 'confirmed'),
        sql<boolean>`exists (
          select 1 from participant_qr_tokens
          where participant_qr_tokens.registration_id = ${registrations.id}
            and participant_qr_tokens.revoked_at is null
        )`,
      ),
    )
    .orderBy(asc(participants.name));

  return Promise.all(
    rows.map(async (row) => {
      const qr = await getRegistrationQr(row.registrationId);

      return {
        registrationId: row.registrationId,
        participantName: row.participantName,
        registrationNumber: row.registrationNumber,
        ticketUrl: qr.ticketUrl,
        qrImageDataUrl: qr.qrImageDataUrl,
      };
    }),
  );
}
