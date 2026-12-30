import { randomUUID } from 'node:crypto';
import type { Dirent } from 'node:fs';
import { mkdir, readdir, rename, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import type {
  BatchDownloadJob,
  BatchDownloadJobType,
  InvitationCardData,
  InvitationCardSettings,
  TicketCardData,
  TicketCardSettings,
} from '@event-platform/shared';
import { and, asc, count, eq, inArray, isNotNull, isNull, lt } from 'drizzle-orm';
import QRCode from 'qrcode';
import { env } from '../../config/env';
import { db } from '../../db/client';
import {
  batchDownloadJobs,
  events,
  participantQrTokens,
  participants,
  registrations,
} from '../../db/schema';
import { AppError, ConflictError, NotFoundError } from '../../lib/app-error';
import { decryptToken } from '../../lib/crypto';
import { logger } from '../../lib/logger';
import { ZipFileWriter } from '../../lib/zip-writer';
import type { EventAccess } from '../events/event.service';
import { getInvitationCardSettings } from '../invitation-cards/invitation-card.service';
import { getTicketCardSettings } from '../ticket-cards/ticket-card-settings';
import {
  loadInvitationTemplate,
  loadTicketCardImageCache,
  renderInvitationCardPng,
  renderTicketCardPng,
  type TicketCardImageCache,
} from './card-renderer';

type BatchDownloadJobRow = typeof batchDownloadJobs.$inferSelect;

interface EligibleParticipant {
  registrationId: string;
  participantName: string;
  registrationNumber: string;
  tokenEncrypted: string;
}

interface SkippedParticipant {
  participantName: string;
  registrationNumber: string;
  reason: string;
}

const QUEUE_CONCURRENCY = 2;
const PARTICIPANT_PAGE_SIZE = 200;
const RETENTION_MS = 6 * 60 * 60 * 1000;
const INITIAL_EXPIRY_MS = 24 * 60 * 60 * 1000;
const ORPHAN_FILE_AGE_MS = 24 * 60 * 60 * 1000;
const JOB_FILE_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.zip(?:\.part)?$/i;

class JobCancelledError extends Error {
  constructor() {
    super('Unduhan dibatalkan.');
    this.name = 'JobCancelledError';
  }
}

const jobQueue: string[] = [];
const knownJobIds = new Set<string>();
const activeControllers = new Map<string, AbortController>();
let activeJobCount = 0;

function toBatchDownloadJob(row: BatchDownloadJobRow): BatchDownloadJob {
  return {
    id: row.id,
    eventId: row.eventId,
    type: row.type as BatchDownloadJobType,
    status: row.status,
    totalCount: row.totalCount,
    processedCount: row.processedCount,
    failedCount: row.failedCount,
    filename: row.filename,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    expiresAt: row.expiresAt.toISOString(),
  };
}

function jobFilePath(jobId: string, suffix = '.zip'): string {
  return path.join(path.resolve(env.BATCH_DOWNLOAD_DIR), `${jobId}${suffix}`);
}

async function removeJobFiles(jobId: string): Promise<void> {
  await Promise.all([
    unlink(jobFilePath(jobId)).catch(() => undefined),
    unlink(jobFilePath(jobId, '.zip.part')).catch(() => undefined),
  ]);
}

function safeFileNamePart(value: string): string {
  const cleaned = value
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return cleaned || 'peserta';
}

function eventLocation(event: typeof events.$inferSelect): string | null {
  const parts = [event.locationName, event.address].filter((value): value is string =>
    Boolean(value),
  );

  if (parts.length > 0) {
    return parts.join(', ');
  }

  return event.locationType === 'online' ? 'Online' : null;
}

function emptyParticipantsMessage(type: BatchDownloadJobType): string {
  if (type === 'invitation-card') {
    return 'Belum ada peserta confirmed dengan QR aktif untuk dibuatkan kartu undangan.';
  }

  if (type === 'qr') {
    return 'Belum ada peserta confirmed dengan QR aktif untuk diunduh.';
  }

  return 'Belum ada peserta confirmed dengan QR aktif untuk dibuatkan tiket.';
}

function zipPrefix(type: BatchDownloadJobType): string {
  if (type === 'invitation-card') {
    return 'kartu-undangan';
  }

  return type === 'qr' ? 'qr' : 'tiket';
}

function activeQrCondition() {
  return and(isNull(participantQrTokens.revokedAt), isNotNull(participantQrTokens.tokenEncrypted));
}

async function countEligibleParticipants(eventId: string): Promise<number> {
  const rows = await db
    .select({ total: count() })
    .from(registrations)
    .innerJoin(participantQrTokens, eq(participantQrTokens.registrationId, registrations.id))
    .where(
      and(
        eq(registrations.eventId, eventId),
        eq(registrations.status, 'confirmed'),
        activeQrCondition(),
      ),
    );

  return Number(rows[0]?.total ?? 0);
}

async function listEligibleParticipantsPage(
  eventId: string,
  limit: number,
  offset: number,
): Promise<EligibleParticipant[]> {
  const rows = await db
    .select({
      registrationId: registrations.id,
      participantName: participants.name,
      registrationNumber: registrations.registrationNumber,
      tokenEncrypted: participantQrTokens.tokenEncrypted,
    })
    .from(registrations)
    .innerJoin(participants, eq(registrations.participantId, participants.id))
    .innerJoin(participantQrTokens, eq(participantQrTokens.registrationId, registrations.id))
    .where(
      and(
        eq(registrations.eventId, eventId),
        eq(registrations.status, 'confirmed'),
        activeQrCondition(),
      ),
    )
    .orderBy(asc(participants.name), asc(registrations.registrationNumber), asc(registrations.id))
    .limit(limit)
    .offset(offset);

  return rows.flatMap((row) =>
    row.tokenEncrypted
      ? [
          {
            registrationId: row.registrationId,
            participantName: row.participantName,
            registrationNumber: row.registrationNumber,
            tokenEncrypted: row.tokenEncrypted,
          },
        ]
      : [],
  );
}

async function findJobForEvent(eventId: string, jobId: string): Promise<BatchDownloadJobRow> {
  const rows = await db
    .select()
    .from(batchDownloadJobs)
    .where(and(eq(batchDownloadJobs.id, jobId), eq(batchDownloadJobs.eventId, eventId)))
    .limit(1);
  const row = rows[0];

  if (!row) {
    throw new NotFoundError('Job unduhan tidak ditemukan.');
  }

  return row;
}

export async function createBatchDownloadJob(
  access: EventAccess,
  userId: string,
  type: BatchDownloadJobType,
): Promise<BatchDownloadJob> {
  if (type === 'invitation-card') {
    const settings = await getInvitationCardSettings(access.event.id);

    if (!settings.templateUrl) {
      throw new ConflictError(
        'INVITATION_CARD_NOT_CONFIGURED',
        'Template kartu undangan belum diunggah.',
      );
    }
  }

  const totalCount = await countEligibleParticipants(access.event.id);

  if (totalCount === 0) {
    throw new AppError(422, 'NO_ELIGIBLE_PARTICIPANTS', emptyParticipantsMessage(type));
  }

  const createdRows = await db
    .insert(batchDownloadJobs)
    .values({
      id: randomUUID(),
      eventId: access.event.id,
      createdBy: userId,
      type,
      status: 'pending',
      totalCount,
      expiresAt: new Date(Date.now() + INITIAL_EXPIRY_MS),
    })
    .returning();
  const created = createdRows[0];

  if (!created) {
    throw new Error('Gagal membuat job unduhan.');
  }

  enqueueJob(created.id);
  return toBatchDownloadJob(created);
}

export async function getBatchDownloadJob(
  access: EventAccess,
  jobId: string,
): Promise<BatchDownloadJob> {
  const row = await findJobForEvent(access.event.id, jobId);
  return toBatchDownloadJob(row);
}

export async function getBatchDownloadFile(
  job: BatchDownloadJob,
): Promise<{ filePath: string; filename: string }> {
  if (new Date(job.expiresAt).getTime() <= Date.now()) {
    throw new NotFoundError('File unduhan sudah kedaluwarsa. Silakan buat unduhan baru.');
  }

  if (job.status !== 'completed' || !job.filename) {
    throw new AppError(409, 'DOWNLOAD_NOT_READY', 'File unduhan belum selesai dibuat.');
  }

  const filePath = jobFilePath(job.id);

  try {
    const fileStat = await stat(filePath);

    if (!fileStat.isFile()) {
      throw new Error('Bukan file.');
    }
  } catch {
    throw new NotFoundError('File unduhan sudah tidak tersedia. Silakan buat ulang.');
  }

  return { filePath, filename: job.filename };
}

export async function cancelBatchDownloadJob(
  access: EventAccess,
  jobId: string,
): Promise<BatchDownloadJob> {
  const row = await findJobForEvent(access.event.id, jobId);

  if (row.status !== 'pending' && row.status !== 'processing') {
    return toBatchDownloadJob(row);
  }

  activeControllers.get(jobId)?.abort();
  const completedAt = new Date();
  const updatedRows = await db
    .update(batchDownloadJobs)
    .set({ status: 'cancelled', errorMessage: null, completedAt })
    .where(
      and(
        eq(batchDownloadJobs.id, jobId),
        eq(batchDownloadJobs.eventId, access.event.id),
        inArray(batchDownloadJobs.status, ['pending', 'processing']),
      ),
    )
    .returning();

  await removeJobFiles(jobId);
  const updated = updatedRows[0];

  if (updated) {
    return toBatchDownloadJob(updated);
  }

  return getBatchDownloadJob(access, jobId);
}

function enqueueJob(jobId: string): void {
  if (knownJobIds.has(jobId)) {
    return;
  }

  knownJobIds.add(jobId);
  jobQueue.push(jobId);
  drainQueue();
}

function drainQueue(): void {
  while (activeJobCount < QUEUE_CONCURRENCY && jobQueue.length > 0) {
    const jobId = jobQueue.shift();

    if (!jobId) {
      continue;
    }

    activeJobCount += 1;
    const controller = new AbortController();
    activeControllers.set(jobId, controller);

    void processBatchDownloadJob(jobId, controller.signal)
      .catch((error) => {
        logger.error({ err: error, batchDownloadJobId: jobId }, 'batch_download_job_crashed');
      })
      .finally(() => {
        activeJobCount -= 1;
        activeControllers.delete(jobId);
        knownJobIds.delete(jobId);
        drainQueue();
      });
  }
}

async function processBatchDownloadJob(jobId: string, signal: AbortSignal): Promise<void> {
  const claimedRows = await db
    .update(batchDownloadJobs)
    .set({ status: 'processing', startedAt: new Date() })
    .where(and(eq(batchDownloadJobs.id, jobId), eq(batchDownloadJobs.status, 'pending')))
    .returning();
  const job = claimedRows[0];

  if (!job) {
    return;
  }

  const tempPath = jobFilePath(job.id, '.zip.part');
  const finalPath = jobFilePath(job.id);
  let writer: ZipFileWriter | null = null;

  try {
    const eventRows = await db.select().from(events).where(eq(events.id, job.eventId)).limit(1);
    const event = eventRows[0];

    if (!event) {
      throw new Error('Event tidak ditemukan.');
    }

    const type = job.type as BatchDownloadJobType;
    let ticketSettings: TicketCardSettings | null = null;
    let invitationSettings: InvitationCardSettings | null = null;
    let ticketImages: TicketCardImageCache | null = null;
    let invitationTemplate: Awaited<ReturnType<typeof loadInvitationTemplate>> | null = null;

    if (type === 'ticket') {
      ticketSettings = await getTicketCardSettings(event.id);
      ticketImages = await loadTicketCardImageCache(
        ticketSettings.backgroundImageUrl,
        ticketSettings.headerImageUrl,
      );
    } else if (type === 'invitation-card') {
      invitationSettings = await getInvitationCardSettings(event.id);

      if (!invitationSettings.templateUrl) {
        throw new ConflictError(
          'INVITATION_CARD_NOT_CONFIGURED',
          'Template kartu undangan belum diunggah.',
        );
      }

      invitationTemplate = await loadInvitationTemplate(invitationSettings.templateUrl);
    }

    let page = await listEligibleParticipantsPage(event.id, PARTICIPANT_PAGE_SIZE, 0);

    if (page.length === 0) {
      throw new AppError(422, 'NO_ELIGIBLE_PARTICIPANTS', emptyParticipantsMessage(type));
    }

    await db
      .update(batchDownloadJobs)
      .set({ processedCount: 0, failedCount: 0 })
      .where(eq(batchDownloadJobs.id, job.id));

    await mkdir(path.dirname(tempPath), { recursive: true });
    // A retry of an interrupted job may leave a stale partial file behind.
    await unlink(tempPath).catch(() => undefined);
    writer = await ZipFileWriter.create(tempPath);

    const prefix = zipPrefix(type);
    const location = eventLocation(event);
    const eventStartsAt = event.startsAt.toISOString();
    const skipped: SkippedParticipant[] = [];
    let processed = 0;
    let failed = 0;
    let lastProgressAt = 0;
    let pageOffset = 0;

    while (page.length > 0) {
      if (signal.aborted) {
        throw new JobCancelledError();
      }

      for (const participant of page) {
        if (signal.aborted) {
          throw new JobCancelledError();
        }

        try {
          const token = decryptToken(participant.tokenEncrypted);
          const ticketUrl = `${env.APP_URL}/q/${token}`;
          const qrBuffer = await QRCode.toBuffer(ticketUrl, {
            type: 'png',
            errorCorrectionLevel: 'M',
            margin: 1,
            width: 360,
          });
          let fileBuffer: Buffer;

          if (type === 'qr') {
            fileBuffer = qrBuffer;
          } else if (type === 'ticket') {
            if (!ticketSettings || !ticketImages) {
              throw new Error('Pengaturan tiket tidak tersedia.');
            }

            const data: TicketCardData = {
              participantName: participant.participantName,
              registrationNumber: participant.registrationNumber,
              eventName: event.name,
              eventStartsAt,
              timezone: event.timezone,
              location,
              qrImageDataUrl: '',
              backgroundImageUrl: ticketSettings.backgroundImageUrl,
              headerImageUrl: ticketSettings.headerImageUrl,
              accentColor: ticketSettings.accentColor,
              showHeaderText: ticketSettings.showHeaderText,
            };
            fileBuffer = await renderTicketCardPng(data, qrBuffer, ticketImages);
          } else {
            if (!invitationSettings || !invitationTemplate) {
              throw new Error('Pengaturan kartu undangan tidak tersedia.');
            }

            const data: InvitationCardData = {
              participantName: participant.participantName,
              registrationNumber: participant.registrationNumber,
              eventName: event.name,
              eventStartsAt,
              timezone: event.timezone,
              location: location ?? '',
              qrImageDataUrl: '',
              templateUrl: invitationSettings.templateUrl ?? '',
              orientation: invitationSettings.orientation,
              showText: invitationSettings.showText,
              accentColor: invitationSettings.accentColor,
              panelColor: invitationSettings.panelColor,
              textColor: invitationSettings.textColor,
              heading: invitationSettings.heading,
              panelPosition: invitationSettings.panelPosition,
              panelCustomY: invitationSettings.panelCustomY,
              qrPosition: invitationSettings.qrPosition,
              qrVerticalPosition: invitationSettings.qrVerticalPosition,
              qrCustomY: invitationSettings.qrCustomY,
            };
            fileBuffer = await renderInvitationCardPng(data, invitationTemplate, qrBuffer);
          }

          if (signal.aborted) {
            throw new JobCancelledError();
          }

          const entryName = `${prefix}-${safeFileNamePart(participant.registrationNumber)}.png`;
          await writer.addFile(entryName, fileBuffer);
        } catch (error) {
          if (error instanceof JobCancelledError) {
            throw error;
          }

          failed += 1;
          skipped.push({
            participantName: participant.participantName,
            registrationNumber: participant.registrationNumber,
            reason: error instanceof Error ? error.message : 'Gagal membuat gambar.',
          });
        }

        processed += 1;
        const now = Date.now();

        if (now - lastProgressAt >= 250) {
          lastProgressAt = now;
          await db
            .update(batchDownloadJobs)
            .set({ processedCount: processed, failedCount: failed })
            .where(eq(batchDownloadJobs.id, job.id));
        }
      }

      pageOffset += page.length;

      if (page.length < PARTICIPANT_PAGE_SIZE) {
        break;
      }

      page = await listEligibleParticipantsPage(event.id, PARTICIPANT_PAGE_SIZE, pageOffset);
    }

    if (signal.aborted) {
      throw new JobCancelledError();
    }

    if (processed - failed === 0) {
      throw new AppError(
        422,
        'BATCH_EXPORT_EMPTY',
        'Tidak ada file yang berhasil dibuat. Pastikan QR peserta masih aktif.',
      );
    }

    if (skipped.length > 0) {
      const reportLines = [
        `${skipped.length} peserta dilewati saat membuat unduhan massal:`,
        '',
        ...skipped.map(
          (item) => `- ${item.participantName} (${item.registrationNumber}): ${item.reason}`,
        ),
      ];
      await writer.addFile('gagal.txt', Buffer.from(reportLines.join('\n'), 'utf8'));
    }

    await writer.close();
    writer = null;

    if (signal.aborted) {
      throw new JobCancelledError();
    }

    await rename(tempPath, finalPath);

    const filename = `${prefix}-${safeFileNamePart(event.slug || event.id)}.zip`;
    const completedAt = new Date();
    const updatedRows = await db
      .update(batchDownloadJobs)
      .set({
        status: 'completed',
        totalCount: processed,
        processedCount: processed,
        failedCount: failed,
        filename,
        errorMessage: null,
        completedAt,
        expiresAt: new Date(completedAt.getTime() + RETENTION_MS),
      })
      .where(and(eq(batchDownloadJobs.id, job.id), eq(batchDownloadJobs.status, 'processing')))
      .returning({ id: batchDownloadJobs.id });

    if (updatedRows.length === 0) {
      await removeJobFiles(job.id);
    }
  } catch (error) {
    if (writer) {
      await writer.abort();
      writer = null;
    } else {
      await removeJobFiles(job.id);
    }

    if (error instanceof JobCancelledError) {
      await db
        .update(batchDownloadJobs)
        .set({ status: 'cancelled', errorMessage: null, completedAt: new Date() })
        .where(
          and(
            eq(batchDownloadJobs.id, job.id),
            inArray(batchDownloadJobs.status, ['pending', 'processing']),
          ),
        );
      return;
    }

    logger.error({ err: error, batchDownloadJobId: job.id }, 'batch_download_job_failed');
    await db
      .update(batchDownloadJobs)
      .set({
        status: 'failed',
        errorMessage:
          error instanceof Error ? error.message.slice(0, 500) : 'Unduhan gagal dibuat.',
        completedAt: new Date(),
      })
      .where(
        and(
          eq(batchDownloadJobs.id, job.id),
          inArray(batchDownloadJobs.status, ['pending', 'processing']),
        ),
      );
  }
}

export async function recoverBatchDownloadJobs(): Promise<void> {
  const interrupted = await db
    .update(batchDownloadJobs)
    .set({
      status: 'failed',
      errorMessage: 'Unduhan terhenti karena server restart. Silakan buat ulang.',
      completedAt: new Date(),
    })
    .where(eq(batchDownloadJobs.status, 'processing'))
    .returning({ id: batchDownloadJobs.id });

  for (const row of interrupted) {
    await removeJobFiles(row.id);
  }

  const pendingRows = await db
    .select({ id: batchDownloadJobs.id })
    .from(batchDownloadJobs)
    .where(eq(batchDownloadJobs.status, 'pending'));

  for (const row of pendingRows) {
    enqueueJob(row.id);
  }
}

async function cleanupOrphanJobFiles(): Promise<void> {
  const directory = path.resolve(env.BATCH_DOWNLOAD_DIR);
  let entries: Dirent[];

  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return;
  }

  const now = Date.now();

  for (const entry of entries) {
    if (!entry.isFile() || !JOB_FILE_PATTERN.test(entry.name)) {
      continue;
    }

    const filePath = path.join(directory, entry.name);

    try {
      const info = await stat(filePath);

      if (now - info.mtimeMs >= ORPHAN_FILE_AGE_MS) {
        await unlink(filePath).catch(() => undefined);
      }
    } catch {
      // File may have been removed by another cleanup or request.
    }
  }
}

export async function cleanupExpiredBatchDownloadJobs(): Promise<void> {
  const expiredRows = await db
    .select({ id: batchDownloadJobs.id })
    .from(batchDownloadJobs)
    .where(lt(batchDownloadJobs.expiresAt, new Date()))
    .limit(500);

  if (expiredRows.length > 0) {
    const ids = expiredRows.map((row) => row.id);

    for (const id of ids) {
      await removeJobFiles(id);
    }

    await db.delete(batchDownloadJobs).where(inArray(batchDownloadJobs.id, ids));
  }

  await cleanupOrphanJobFiles();
}
