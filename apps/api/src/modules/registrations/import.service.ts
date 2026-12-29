import type {
  AuthUser,
  CommitParticipantImportRequest,
  ImportDetail,
  ImportRow,
  ImportStatus,
} from '@event-platform/shared';
import { MAX_IMPORT_BYTES, MAX_IMPORT_ROWS } from '@event-platform/shared';
import ExcelJS from 'exceljs';
import { parse as parseCsv } from 'csv-parse/sync';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import path from 'node:path';
import type { Request } from 'express';
import { db } from '../../db/client';
import {
  auditLogs,
  eventCustomFields,
  events,
  participantImports,
  participantImportRows,
  participantQrTokens,
  participants,
  registrationAnswers,
  registrations,
} from '../../db/schema';
import { AppError, ConflictError, NotFoundError } from '../../lib/app-error';
import { logger } from '../../lib/logger';
import { generateQrPayload } from './qr.service';
import { getRegistrationDetail, notifyRegistrationStatus } from './registration.service';
import { ensureEventWritable, eventAuditValues, type EventAccess } from '../events/event.service';

interface ParsedFile {
  headers: string[];
  rows: Array<Record<string, string>>;
}

interface NormalizedImportRow {
  name: string;
  email: string | null;
  phone: string | null;
  institution: string | null;
  custom: Record<string, string>;
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '_');
}

function normalizePhone(value: string | undefined): string | null {
  if (!value) {
    return null;
  }
  const normalized = value.replace(/[\s-]/g, '').trim();
  return normalized.length > 0 ? normalized : null;
}

function isXlsxBuffer(buffer: Buffer): boolean {
  // XLSX is a ZIP container (PK..)
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  );
}

function isProbablyCsv(buffer: Buffer): boolean {
  // Reject obvious binary files for CSV.
  const sample = buffer.subarray(0, Math.min(buffer.length, 512));
  let control = 0;
  for (const b of sample) {
    if (b === 0) return false;
    if (b < 7 || (b > 13 && b < 32)) control++;
  }
  return control / Math.max(1, sample.length) < 0.1;
}

async function parseImportFile(buffer: Buffer, filename: string): Promise<ParsedFile> {
  const safeName = path.basename(filename);
  const extension = safeName.toLowerCase().split('.').pop();

  if (extension === 'csv') {
    if (!isProbablyCsv(buffer)) {
      throw new AppError(422, 'INVALID_FILE_TYPE', 'File CSV tidak valid.');
    }
    const records = parseCsv(buffer.toString('utf8'), {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    }) as Array<Record<string, unknown>>;
    const headers = records.length > 0 ? Object.keys(records[0] ?? {}) : [];
    return {
      headers: headers.map(normalizeHeader),
      rows: records.map((record) => {
        const normalized: Record<string, string> = {};
        for (const [key, value] of Object.entries(record)) {
          normalized[normalizeHeader(key)] =
            value === null || value === undefined ? '' : String(value);
        }
        return normalized;
      }),
    };
  }

  if (extension === 'xlsx') {
    if (buffer.length > MAX_IMPORT_BYTES) {
      throw new AppError(422, 'FILE_TOO_LARGE', 'Ukuran file melebihi batas 5 MB.');
    }
    if (!isXlsxBuffer(buffer)) {
      throw new AppError(422, 'INVALID_FILE_TYPE', 'File XLSX tidak valid.');
    }

    const workbook = new ExcelJS.Workbook();
    // Buffer generics differ between @types/node and exceljs; runtime value is a Buffer.
    await workbook.xlsx.load(buffer as never);
    const worksheet = workbook.worksheets[0];

    if (!worksheet) {
      throw new AppError(422, 'EMPTY_FILE', 'File tidak memiliki worksheet.');
    }

    const headerRow = worksheet.getRow(1);
    const headers: string[] = [];
    const headerMap = new Map<number, string>();

    headerRow.eachCell((cell, colNumber) => {
      const header = normalizeHeader(String(cell.text ?? ''));
      if (header) {
        headers.push(header);
        headerMap.set(colNumber, header);
      }
    });

    const rows: Array<Record<string, string>> = [];

    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) {
        return;
      }

      const record: Record<string, string> = {};
      let hasValue = false;

      for (const [colNumber, header] of headerMap.entries()) {
        const value = row.getCell(colNumber).text ?? '';
        record[header] = value;
        if (value.trim()) {
          hasValue = true;
        }
      }

      if (hasValue) {
        rows.push(record);
      }
    });

    return { headers, rows };
  }

  throw new AppError(422, 'UNSUPPORTED_FILE', 'Format file harus CSV atau XLSX.');
}

function mapImportSummary(row: typeof participantImports.$inferSelect) {
  return {
    id: row.id,
    eventId: row.eventId,
    filename: row.filename,
    status: row.status as ImportStatus,
    totalRows: row.totalRows,
    validRows: row.validRows,
    invalidRows: row.invalidRows,
    duplicateRows: row.duplicateRows,
    createdRows: row.createdRows,
    errorSummary: row.errorSummary,
    createdAt: row.createdAt.toISOString(),
    committedAt: row.committedAt?.toISOString() ?? null,
  };
}

function mapImportRow(row: typeof participantImportRows.$inferSelect): ImportRow {
  return {
    id: row.id,
    rowNumber: row.rowNumber,
    rawData: row.rawData,
    normalizedData: row.normalizedData,
    errors: row.errors,
    status: row.status,
  };
}

async function getImportRecord(eventId: string, importId: string) {
  const rows = await db
    .select()
    .from(participantImports)
    .where(and(eq(participantImports.id, importId), eq(participantImports.eventId, eventId)))
    .limit(1);
  const record = rows[0];

  if (!record) {
    throw new NotFoundError('Import tidak ditemukan.');
  }

  return record;
}

export async function getImportDetail(eventId: string, importId: string): Promise<ImportDetail> {
  const record = await getImportRecord(eventId, importId);
  const rows = await db
    .select()
    .from(participantImportRows)
    .where(eq(participantImportRows.importId, record.id))
    .orderBy(asc(participantImportRows.rowNumber));

  return {
    ...mapImportSummary(record),
    rows: rows.map(mapImportRow),
  };
}

export async function createParticipantImport(
  actor: AuthUser,
  access: EventAccess,
  file: Express.Multer.File,
  request?: Request,
): Promise<ImportDetail> {
  ensureEventWritable(access);

  if (access.event.status === 'completed') {
    throw new AppError(
      403,
      'EVENT_COMPLETED',
      'Event sudah selesai dan tidak menerima import peserta baru.',
    );
  }

  if (file.size > MAX_IMPORT_BYTES) {
    throw new AppError(422, 'FILE_TOO_LARGE', 'Ukuran file melebihi batas 5 MB.');
  }

  const parsed = await parseImportFile(file.buffer, file.originalname);

  if (parsed.rows.length === 0) {
    throw new AppError(422, 'EMPTY_FILE', 'File tidak berisi data peserta.');
  }
  if (parsed.rows.length > MAX_IMPORT_ROWS) {
    throw new AppError(422, 'TOO_MANY_ROWS', `Maksimal ${MAX_IMPORT_ROWS} baris per import.`);
  }

  const fields = await db
    .select()
    .from(eventCustomFields)
    .where(
      and(eq(eventCustomFields.eventId, access.event.id), eq(eventCustomFields.isActive, true)),
    )
    .orderBy(asc(eventCustomFields.sortOrder));

  const existingRows = await db
    .select({
      email: participants.email,
      phone: participants.phone,
    })
    .from(registrations)
    .innerJoin(participants, eq(registrations.participantId, participants.id))
    .where(
      and(
        eq(registrations.eventId, access.event.id),
        inArray(registrations.status, ['pending', 'confirmed']),
      ),
    );

  const existingEmails = new Set(
    existingRows
      .map((row) => row.email?.toLowerCase())
      .filter((value): value is string => Boolean(value)),
  );
  const existingPhones = new Set(
    existingRows.map((row) => row.phone).filter((value): value is string => Boolean(value)),
  );

  const seenEmails = new Set<string>();
  const seenPhones = new Set<string>();
  const normalizedRows: Array<{
    rowNumber: number;
    raw: Record<string, string>;
    normalized: NormalizedImportRow;
    errors: string[];
    duplicate: boolean;
  }> = [];

  for (const [index, raw] of parsed.rows.entries()) {
    const rowNumber = index + 2;
    const errors: string[] = [];
    const name = (raw.name ?? '').trim();
    const email = (raw.email ?? '').trim().toLowerCase() || null;
    const phone = normalizePhone(raw.phone);
    const institution = (raw.institution ?? '').trim() || null;

    if (!name) {
      errors.push('Nama wajib diisi.');
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push('Format email tidak valid.');
    }

    const custom: Record<string, string> = {};

    for (const field of fields) {
      const value = (raw[field.fieldKey] ?? '').trim();

      if (field.isRequired && !value) {
        errors.push(`Field ${field.label} wajib diisi.`);
        continue;
      }

      if (!value) {
        continue;
      }

      if (
        (field.fieldType === 'select' || field.fieldType === 'radio') &&
        !field.options.includes(value)
      ) {
        errors.push(`Nilai ${field.label} tidak ada dalam opsi.`);
        continue;
      }

      custom[field.fieldKey] = value;
    }

    let duplicate = false;
    const emailKey = email?.toLowerCase();
    const phoneKey = phone;

    if (emailKey && (existingEmails.has(emailKey) || seenEmails.has(emailKey))) {
      duplicate = true;
      errors.push('Email sudah terdaftar pada event ini.');
    }
    if (phoneKey && (existingPhones.has(phoneKey) || seenPhones.has(phoneKey))) {
      duplicate = true;
      errors.push('Nomor telepon sudah terdaftar pada event ini.');
    }

    if (!duplicate && emailKey) {
      seenEmails.add(emailKey);
    }
    if (!duplicate && phoneKey) {
      seenPhones.add(phoneKey);
    }

    normalizedRows.push({
      rowNumber,
      raw,
      normalized: {
        name,
        email,
        phone,
        institution,
        custom,
      },
      errors,
      duplicate,
    });
  }

  const validRows = normalizedRows.filter((row) => row.errors.length === 0).length;
  const duplicateRows = normalizedRows.filter(
    (row) => row.duplicate && row.errors.length > 0,
  ).length;
  const invalidRows = normalizedRows.filter(
    (row) => !row.duplicate && row.errors.length > 0,
  ).length;

  const created = await db.transaction(async (tx) => {
    const importRows = await tx
      .insert(participantImports)
      .values({
        eventId: access.event.id,
        uploadedBy: actor.id,
        filename: file.originalname,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        status: 'validated',
        totalRows: normalizedRows.length,
        validRows,
        invalidRows,
        duplicateRows,
        errorSummary: {
          invalidRows,
          duplicateRows,
        },
      })
      .returning();
    const importRecord = importRows[0];

    if (!importRecord) {
      throw new Error('Gagal membuat import.');
    }

    await tx.insert(participantImportRows).values(
      normalizedRows.map((row) => ({
        importId: importRecord.id,
        rowNumber: row.rowNumber,
        rawData: row.raw,
        normalizedData: row.normalized as unknown as Record<string, unknown>,
        errors: row.errors,
        status: row.duplicate
          ? ('duplicate' as const)
          : row.errors.length > 0
            ? ('invalid' as const)
            : ('valid' as const),
      })),
    );

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'participant_import',
        entityId: importRecord.id,
        action: 'participant.import.create',
        afterData: {
          filename: file.originalname,
          totalRows: normalizedRows.length,
          validRows,
          invalidRows,
          duplicateRows,
        },
        request,
      }),
    );

    return importRecord;
  });

  return getImportDetail(access.event.id, created.id);
}

async function notifyImportedParticipants(
  access: EventAccess,
  registrationIds: string[],
): Promise<void> {
  const concurrency = 5;
  let cursor = 0;

  async function worker() {
    for (;;) {
      const registrationId = registrationIds[cursor];
      cursor += 1;

      if (!registrationId) {
        return;
      }

      try {
        const detail = await getRegistrationDetail(access.event.id, registrationId);
        await notifyRegistrationStatus(access, detail);
      } catch (error) {
        logger.error({ err: error, registrationId }, 'participant_import_notify_failed');
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, registrationIds.length) }, () => worker()),
  );
}

export async function commitParticipantImport(
  actor: AuthUser,
  access: EventAccess,
  importId: string,
  input: CommitParticipantImportRequest = { sendNotification: true },
  request?: Request,
): Promise<ImportDetail> {
  ensureEventWritable(access);

  if (access.event.status === 'completed') {
    throw new AppError(
      403,
      'EVENT_COMPLETED',
      'Event sudah selesai dan tidak menerima import peserta baru.',
    );
  }

  const importRecord = await getImportRecord(access.event.id, importId);

  if (importRecord.status === 'committed') {
    return getImportDetail(access.event.id, importRecord.id);
  }
  if (importRecord.status !== 'validated') {
    throw new ConflictError('IMPORT_NOT_READY', 'Import belum siap untuk di-commit.');
  }

  const fields = await db
    .select()
    .from(eventCustomFields)
    .where(eq(eventCustomFields.eventId, access.event.id));
  const fieldByKey = new Map(fields.map((field) => [field.fieldKey, field]));
  const createdRegistrationIds: string[] = [];

  await db.transaction(async (tx) => {
    const lockedEventRows = await tx
      .select({ id: events.id, capacity: events.capacity })
      .from(events)
      .where(eq(events.id, access.event.id))
      .for('update');
    const lockedEvent = lockedEventRows[0];
    if (!lockedEvent) {
      throw new NotFoundError('Event tidak ditemukan.');
    }

    const validRows = await tx
      .select()
      .from(participantImportRows)
      .where(
        and(
          eq(participantImportRows.importId, importRecord.id),
          eq(participantImportRows.status, 'valid'),
        ),
      )
      .orderBy(asc(participantImportRows.rowNumber));

    if (lockedEvent.capacity !== null) {
      const currentCountRows = await tx
        .select({ count: sql<number>`count(*)` })
        .from(registrations)
        .where(
          and(
            eq(registrations.eventId, access.event.id),
            inArray(registrations.status, ['pending', 'confirmed']),
          ),
        );
      const currentCount = Number(currentCountRows[0]?.count ?? 0);

      if (currentCount + validRows.length > lockedEvent.capacity) {
        throw new ConflictError(
          'CAPACITY_REACHED',
          'Kuota event tidak mencukupi untuk seluruh baris import.',
        );
      }
    }

    let createdRows = 0;
    let skippedRows = 0;

    for (const row of validRows) {
      const normalized = row.normalizedData as unknown as NormalizedImportRow;

      const duplicateRows = await tx
        .select({ id: registrations.id })
        .from(registrations)
        .innerJoin(participants, eq(registrations.participantId, participants.id))
        .where(
          and(
            eq(registrations.eventId, access.event.id),
            inArray(registrations.status, ['pending', 'confirmed']),
            normalized.email
              ? eq(participants.email, normalized.email)
              : normalized.phone
                ? eq(participants.phone, normalized.phone)
                : sql`false`,
          ),
        )
        .limit(1);

      if (duplicateRows.length > 0) {
        await tx
          .update(participantImportRows)
          .set({ status: 'skipped' })
          .where(eq(participantImportRows.id, row.id));
        skippedRows += 1;
        continue;
      }

      const participantRows = await tx
        .insert(participants)
        .values({
          organizationId: access.event.organizationId,
          name: normalized.name,
          email: normalized.email,
          phone: normalized.phone,
          institution: normalized.institution,
          createdBy: actor.id,
        })
        .returning();
      const participant = participantRows[0];

      if (!participant) {
        throw new Error('Gagal membuat peserta dari import.');
      }

      const sequenceRows = await tx
        .update(events)
        .set({ registrationSeq: sql`${events.registrationSeq} + 1` })
        .where(eq(events.id, access.event.id))
        .returning({
          seq: events.registrationSeq,
          eventCode: events.eventCode,
        });
      const sequence = sequenceRows[0];

      if (!sequence) {
        throw new NotFoundError('Event tidak ditemukan.');
      }

      const registrationNumber = `${sequence.eventCode ?? 'EVT'}-${String(sequence.seq).padStart(5, '0')}`;
      const now = new Date();
      const registrationRows = await tx
        .insert(registrations)
        .values({
          eventId: access.event.id,
          participantId: participant.id,
          registrationNumber,
          source: 'import',
          status: 'confirmed',
          registeredAt: now,
          confirmedAt: now,
          confirmedBy: actor.id,
          createdBy: actor.id,
        })
        .returning();
      const registration = registrationRows[0];

      if (!registration) {
        throw new Error('Gagal membuat registrasi dari import.');
      }

      for (const [fieldKey, value] of Object.entries(normalized.custom)) {
        const field = fieldByKey.get(fieldKey);
        if (field) {
          await tx.insert(registrationAnswers).values({
            registrationId: registration.id,
            customFieldId: field.id,
            value,
          });
        }
      }

      const qr = generateQrPayload();
      await tx.insert(participantQrTokens).values({
        registrationId: registration.id,
        tokenHash: qr.tokenHash,
        tokenEncrypted: qr.tokenEncrypted,
      });

      await tx
        .update(participantImportRows)
        .set({ status: 'imported' })
        .where(eq(participantImportRows.id, row.id));
      createdRegistrationIds.push(registration.id);
      createdRows += 1;
    }

    await tx
      .update(participantImports)
      .set({
        status: 'committed',
        createdRows,
        duplicateRows: importRecord.duplicateRows + skippedRows,
        committedAt: new Date(),
      })
      .where(eq(participantImports.id, importRecord.id));

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'participant_import',
        entityId: importRecord.id,
        action: 'participant.import.commit',
        afterData: {
          createdRows,
          skippedRows,
          sendNotification: input.sendNotification,
        },
        request,
      }),
    );
  });

  if (input.sendNotification && createdRegistrationIds.length > 0) {
    await notifyImportedParticipants(access, createdRegistrationIds);
  }

  return getImportDetail(access.event.id, importRecord.id);
}

export async function buildImportTemplate(
  access: EventAccess,
  format: 'xlsx' | 'csv',
): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
  const fields = await db
    .select()
    .from(eventCustomFields)
    .where(
      and(eq(eventCustomFields.eventId, access.event.id), eq(eventCustomFields.isActive, true)),
    )
    .orderBy(asc(eventCustomFields.sortOrder));

  const headers = [
    'name',
    'email',
    'phone',
    'institution',
    ...fields.map((field) => field.fieldKey),
  ];
  const sample = [
    'Contoh Peserta',
    'peserta@example.com',
    '08123456789',
    'Institusi Contoh',
    ...fields.map(() => ''),
  ];

  if (format === 'csv') {
    const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const content = [headers, sample].map((row) => row.map(escape).join(',')).join('\n');
    return {
      buffer: Buffer.from(content, 'utf8'),
      filename: `${access.event.slug}-participant-template.csv`,
      contentType: 'text/csv; charset=utf-8',
    };
  }

  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Peserta');
  worksheet.addRow(headers);
  worksheet.addRow(sample);
  worksheet.getRow(1).font = { bold: true };
  worksheet.columns = headers.map(() => ({ width: 22 }));

  const buffer = await workbook.xlsx.writeBuffer();

  return {
    buffer: Buffer.from(buffer),
    filename: `${access.event.slug}-participant-template.xlsx`,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}
