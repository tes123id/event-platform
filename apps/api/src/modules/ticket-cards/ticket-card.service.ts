import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  AuthUser,
  TicketCardData,
  TicketCardSettings,
  UpdateTicketCardSettingsRequest,
} from '@event-platform/shared';
import { and, eq } from 'drizzle-orm';
import type { Request } from 'express';
import { env } from '../../config/env';
import { db } from '../../db/client';
import { auditLogs, eventSettings, events, participants, registrations } from '../../db/schema';
import { AppError, ConflictError, NotFoundError } from '../../lib/app-error';
import { logger } from '../../lib/logger';
import { ensureEventWritable, eventAuditValues, type EventAccess } from '../events/event.service';
import { listParticipantQrBatch } from '../registrations/registration.service';
import { getRegistrationQr } from '../registrations/qr.service';
import { getTicketCardSettings } from './ticket-card-settings';

const IMAGE_DIR = 'ticket-customization';
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const IMAGE_MIME_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

export type TicketCardImageKind = 'background' | 'header';

function hasValidImageSignature(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === 'image/png') {
    return buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }

  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  if (mimeType === 'image/webp') {
    return buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  }

  return false;
}

async function persistSettings(
  actor: AuthUser,
  access: EventAccess,
  settings: TicketCardSettings,
  action: string,
  before: TicketCardSettings,
  request?: Request,
): Promise<TicketCardSettings> {
  await db.transaction(async (tx) => {
    const existing = await tx
      .select({ settings: eventSettings.settings })
      .from(eventSettings)
      .where(eq(eventSettings.eventId, access.event.id))
      .limit(1);
    const current = (existing[0]?.settings ?? {}) as Record<string, unknown>;

    await tx
      .insert(eventSettings)
      .values({
        eventId: access.event.id,
        settings: { ...current, ticketCard: settings },
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: eventSettings.eventId,
        set: {
          settings: { ...current, ticketCard: settings },
          updatedAt: new Date(),
        },
      });

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'event_ticket_card',
        entityId: access.event.id,
        action,
        beforeData: before,
        afterData: settings,
        request,
      }),
    );
  });

  return settings;
}

export async function updateTicketCardSettings(
  actor: AuthUser,
  access: EventAccess,
  input: UpdateTicketCardSettingsRequest,
  request?: Request,
): Promise<TicketCardSettings> {
  ensureEventWritable(access);
  const before = await getTicketCardSettings(access.event.id);
  const next: TicketCardSettings = { ...before, accentColor: input.accentColor };

  return persistSettings(actor, access, next, 'event.ticket_card.settings.update', before, request);
}

function imagePath(url: string): string | null {
  if (!url.startsWith(`/uploads/${IMAGE_DIR}/`)) {
    return null;
  }

  return path.join(path.resolve(env.UPLOAD_DIR, IMAGE_DIR), path.basename(url));
}

async function deleteImageFile(url: string | null): Promise<void> {
  if (!url) {
    return;
  }

  const filePath = imagePath(url);

  if (!filePath) {
    return;
  }

  try {
    await unlink(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      logger.warn({ err: error, filePath }, 'ticket_card_image_delete_failed');
    }
  }
}

export async function uploadTicketCardImage(
  actor: AuthUser,
  access: EventAccess,
  kind: TicketCardImageKind,
  file: Express.Multer.File,
  request?: Request,
): Promise<TicketCardSettings> {
  ensureEventWritable(access);

  if (file.size > MAX_IMAGE_SIZE) {
    throw new AppError(422, 'FILE_TOO_LARGE', 'Ukuran gambar maksimal 5 MB.');
  }

  const extension = IMAGE_MIME_EXTENSIONS[file.mimetype];

  if (!extension || !hasValidImageSignature(file.buffer, file.mimetype)) {
    throw new AppError(
      422,
      'INVALID_FILE_TYPE',
      'Gambar harus berupa PNG, JPG, atau WebP yang valid.',
    );
  }

  const before = await getTicketCardSettings(access.event.id);
  const directory = path.resolve(env.UPLOAD_DIR, IMAGE_DIR);
  const filename = `${access.event.id}-${Date.now()}-${randomUUID().slice(0, 8)}.${extension}`;
  const filePath = path.join(directory, filename);

  await mkdir(directory, { recursive: true });
  await writeFile(filePath, file.buffer);

  const imageUrl = `/uploads/${IMAGE_DIR}/${filename}`;
  const field = kind === 'background' ? 'backgroundImageUrl' : 'headerImageUrl';
  const previousUrl = before[field];
  const next: TicketCardSettings = { ...before, [field]: imageUrl };

  try {
    const settings = await persistSettings(
      actor,
      access,
      next,
      `event.ticket_card.${kind}.upload`,
      before,
      request,
    );

    if (previousUrl && previousUrl !== imageUrl) {
      await deleteImageFile(previousUrl);
    }

    return settings;
  } catch (error) {
    await deleteImageFile(imageUrl);
    throw error;
  }
}

export async function deleteTicketCardImage(
  actor: AuthUser,
  access: EventAccess,
  kind: TicketCardImageKind,
  request?: Request,
): Promise<TicketCardSettings> {
  ensureEventWritable(access);
  const before = await getTicketCardSettings(access.event.id);
  const field = kind === 'background' ? 'backgroundImageUrl' : 'headerImageUrl';
  const next: TicketCardSettings = { ...before, [field]: null };
  const settings = await persistSettings(
    actor,
    access,
    next,
    `event.ticket_card.${kind}.delete`,
    before,
    request,
  );

  await deleteImageFile(before[field]);
  return settings;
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

function cardData(
  access: EventAccess,
  settings: TicketCardSettings,
  participant: {
    participantName: string;
    registrationNumber: string;
    qrImageDataUrl: string;
  },
): TicketCardData {
  return {
    participantName: participant.participantName,
    registrationNumber: participant.registrationNumber,
    eventName: access.event.name,
    eventStartsAt: access.event.startsAt.toISOString(),
    timezone: access.event.timezone,
    location: eventLocation(access.event),
    qrImageDataUrl: participant.qrImageDataUrl,
    backgroundImageUrl: settings.backgroundImageUrl,
    headerImageUrl: settings.headerImageUrl,
    accentColor: settings.accentColor,
  };
}

export async function listTicketCardBatch(access: EventAccess): Promise<TicketCardData[]> {
  const [settings, items] = await Promise.all([
    getTicketCardSettings(access.event.id),
    listParticipantQrBatch(access.event.id),
  ]);

  return items.map((item) =>
    cardData(access, settings, {
      participantName: item.participantName,
      registrationNumber: item.registrationNumber,
      qrImageDataUrl: item.qrImageDataUrl,
    }),
  );
}

export async function getTicketCardData(
  access: EventAccess,
  registrationId: string,
): Promise<TicketCardData> {
  const rows = await db
    .select({
      registration: registrations,
      participant: participants,
    })
    .from(registrations)
    .innerJoin(participants, eq(registrations.participantId, participants.id))
    .where(and(eq(registrations.id, registrationId), eq(registrations.eventId, access.event.id)))
    .limit(1);
  const row = rows[0];

  if (!row) {
    throw new NotFoundError('Registrasi tidak ditemukan.');
  }

  if (row.registration.status !== 'confirmed') {
    throw new ConflictError(
      'REGISTRATION_NOT_CONFIRMED',
      'Tiket hanya tersedia untuk peserta confirmed.',
    );
  }

  const [settings, qr] = await Promise.all([
    getTicketCardSettings(access.event.id),
    getRegistrationQr(row.registration.id),
  ]);

  return cardData(access, settings, {
    participantName: row.participant.name,
    registrationNumber: row.registration.registrationNumber,
    qrImageDataUrl: qr.qrImageDataUrl,
  });
}
