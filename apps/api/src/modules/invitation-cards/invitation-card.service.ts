import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  AuthUser,
  InvitationCardData,
  InvitationCardOrientation,
  InvitationCardRecipient,
  InvitationCardSettings,
  UpdateInvitationCardSettingsRequest,
} from '@event-platform/shared';
import { and, eq, sql } from 'drizzle-orm';
import type { Request } from 'express';
import { env } from '../../config/env';
import { db } from '../../db/client';
import { auditLogs, eventSettings, events, participants, registrations } from '../../db/schema';
import { AppError, ConflictError, NotFoundError } from '../../lib/app-error';
import { logger } from '../../lib/logger';
import { ensureEventWritable, eventAuditValues, type EventAccess } from '../events/event.service';
import { getRegistrationQr } from '../registrations/qr.service';

const TEMPLATE_DIR = 'invitation-templates';
const MAX_TEMPLATE_SIZE = 5 * 1024 * 1024;
const TEMPLATE_MIME_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

export const DEFAULT_INVITATION_CARD_SETTINGS: InvitationCardSettings = {
  orientation: 'portrait',
  templateUrl: null,
  showText: true,
  accentColor: '#4f46e5',
  panelColor: '#ffffff',
  textColor: '#0f172a',
  heading: 'KARTU UNDANGAN',
  panelPosition: 'bottom',
  panelCustomY: 50,
  qrPosition: 'right',
  qrVerticalPosition: 'center',
  qrCustomY: 50,
};

function parseHexColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)
    ? value.toLowerCase()
    : fallback;
}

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

type StoredSettings = {
  invitationCard?: Partial<InvitationCardSettings>;
};

function parseVerticalPosition(
  value: unknown,
  fallback: InvitationCardSettings['panelPosition'],
): InvitationCardSettings['panelPosition'] {
  return value === 'top' || value === 'center' || value === 'bottom' || value === 'custom'
    ? value
    : fallback;
}

function parseCustomY(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(100, Math.max(0, value))
    : fallback;
}

function parseInvitationCardSettings(raw: unknown): InvitationCardSettings {
  const value =
    raw && typeof raw === 'object' ? (raw as Partial<InvitationCardSettings>) : undefined;
  const orientation: InvitationCardOrientation =
    value?.orientation === 'landscape' ? 'landscape' : 'portrait';

  return {
    orientation,
    templateUrl:
      typeof value?.templateUrl === 'string' && value.templateUrl.trim().length > 0
        ? value.templateUrl
        : null,
    showText:
      typeof value?.showText === 'boolean'
        ? value.showText
        : DEFAULT_INVITATION_CARD_SETTINGS.showText,
    accentColor: parseHexColor(value?.accentColor, DEFAULT_INVITATION_CARD_SETTINGS.accentColor),
    panelColor: parseHexColor(value?.panelColor, DEFAULT_INVITATION_CARD_SETTINGS.panelColor),
    textColor: parseHexColor(value?.textColor, DEFAULT_INVITATION_CARD_SETTINGS.textColor),
    heading:
      typeof value?.heading === 'string' && value.heading.trim().length > 0
        ? value.heading.trim().slice(0, 60)
        : DEFAULT_INVITATION_CARD_SETTINGS.heading,
    panelPosition: parseVerticalPosition(
      value?.panelPosition,
      DEFAULT_INVITATION_CARD_SETTINGS.panelPosition,
    ),
    panelCustomY: parseCustomY(value?.panelCustomY, DEFAULT_INVITATION_CARD_SETTINGS.panelCustomY),
    qrPosition:
      value?.qrPosition === 'left' || value?.qrPosition === 'right'
        ? value.qrPosition
        : DEFAULT_INVITATION_CARD_SETTINGS.qrPosition,
    qrVerticalPosition: parseVerticalPosition(
      value?.qrVerticalPosition,
      DEFAULT_INVITATION_CARD_SETTINGS.qrVerticalPosition,
    ),
    qrCustomY: parseCustomY(value?.qrCustomY, DEFAULT_INVITATION_CARD_SETTINGS.qrCustomY),
  };
}

async function getSettingsRow(eventId: string) {
  const rows = await db
    .select({ settings: eventSettings.settings })
    .from(eventSettings)
    .where(eq(eventSettings.eventId, eventId))
    .limit(1);

  return rows[0]?.settings ?? {};
}

export async function getInvitationCardSettings(eventId: string): Promise<InvitationCardSettings> {
  const settings = await getSettingsRow(eventId);
  return parseInvitationCardSettings((settings as StoredSettings).invitationCard);
}

async function persistSettings(
  actor: AuthUser,
  access: EventAccess,
  settings: InvitationCardSettings,
  action: string,
  before: InvitationCardSettings,
  request?: Request,
): Promise<InvitationCardSettings> {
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
        settings: { ...current, invitationCard: settings },
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: eventSettings.eventId,
        set: {
          settings: { ...current, invitationCard: settings },
          updatedAt: new Date(),
        },
      });

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'event_invitation_card',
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

export async function updateInvitationCardSettings(
  actor: AuthUser,
  access: EventAccess,
  input: UpdateInvitationCardSettingsRequest,
  request?: Request,
): Promise<InvitationCardSettings> {
  ensureEventWritable(access);
  const before = await getInvitationCardSettings(access.event.id);
  const next: InvitationCardSettings = {
    ...before,
    ...(input.orientation !== undefined ? { orientation: input.orientation } : {}),
    ...(input.showText !== undefined ? { showText: input.showText } : {}),
    ...(input.accentColor !== undefined ? { accentColor: input.accentColor } : {}),
    ...(input.panelColor !== undefined ? { panelColor: input.panelColor } : {}),
    ...(input.textColor !== undefined ? { textColor: input.textColor } : {}),
    ...(input.heading !== undefined ? { heading: input.heading } : {}),
    ...(input.panelPosition !== undefined ? { panelPosition: input.panelPosition } : {}),
    ...(input.panelCustomY !== undefined ? { panelCustomY: input.panelCustomY } : {}),
    ...(input.qrPosition !== undefined ? { qrPosition: input.qrPosition } : {}),
    ...(input.qrVerticalPosition !== undefined
      ? { qrVerticalPosition: input.qrVerticalPosition }
      : {}),
    ...(input.qrCustomY !== undefined ? { qrCustomY: input.qrCustomY } : {}),
  };

  return persistSettings(
    actor,
    access,
    next,
    'event.invitation_card.settings.update',
    before,
    request,
  );
}

function templatePath(url: string): string | null {
  if (!url.startsWith(`/uploads/${TEMPLATE_DIR}/`)) {
    return null;
  }

  const filename = path.basename(url);
  return path.join(path.resolve(env.UPLOAD_DIR, TEMPLATE_DIR), filename);
}

async function deleteTemplateFile(url: string | null): Promise<void> {
  if (!url) {
    return;
  }

  const filePath = templatePath(url);

  if (!filePath) {
    return;
  }

  try {
    await unlink(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      logger.warn({ err: error, filePath }, 'invitation_card_template_delete_failed');
    }
  }
}

export async function uploadInvitationCardTemplate(
  actor: AuthUser,
  access: EventAccess,
  file: Express.Multer.File,
  orientation?: InvitationCardOrientation,
  request?: Request,
): Promise<InvitationCardSettings> {
  ensureEventWritable(access);

  if (file.size > MAX_TEMPLATE_SIZE) {
    throw new AppError(422, 'FILE_TOO_LARGE', 'Ukuran template maksimal 5 MB.');
  }

  const extension = TEMPLATE_MIME_EXTENSIONS[file.mimetype];

  if (!extension || !hasValidImageSignature(file.buffer, file.mimetype)) {
    throw new AppError(
      422,
      'INVALID_FILE_TYPE',
      'Template harus berupa gambar PNG, JPG, atau WebP yang valid.',
    );
  }

  const before = await getInvitationCardSettings(access.event.id);
  const directory = path.resolve(env.UPLOAD_DIR, TEMPLATE_DIR);
  const filename = `${access.event.id}-${Date.now()}-${randomUUID().slice(0, 8)}.${extension}`;
  const filePath = path.join(directory, filename);

  await mkdir(directory, { recursive: true });
  await writeFile(filePath, file.buffer);

  const templateUrl = `/uploads/${TEMPLATE_DIR}/${filename}`;
  const next = { ...before, orientation: orientation ?? before.orientation, templateUrl };

  try {
    const settings = await persistSettings(
      actor,
      access,
      next,
      'event.invitation_card.template.upload',
      before,
      request,
    );

    if (before.templateUrl && before.templateUrl !== templateUrl) {
      await deleteTemplateFile(before.templateUrl);
    }

    return settings;
  } catch (error) {
    await deleteTemplateFile(templateUrl);
    throw error;
  }
}

export async function deleteInvitationCardTemplate(
  actor: AuthUser,
  access: EventAccess,
  request?: Request,
): Promise<InvitationCardSettings> {
  ensureEventWritable(access);
  const before = await getInvitationCardSettings(access.event.id);
  const next = { ...before, templateUrl: null };
  const settings = await persistSettings(
    actor,
    access,
    next,
    'event.invitation_card.template.delete',
    before,
    request,
  );

  await deleteTemplateFile(before.templateUrl);
  return settings;
}

function eventLocation(event: typeof events.$inferSelect): string {
  const parts = [event.locationName, event.address].filter((value): value is string =>
    Boolean(value),
  );

  if (parts.length > 0) {
    return parts.join(', ');
  }

  return event.locationType === 'online' ? 'Online' : '';
}

export async function listInvitationCardRecipients(
  access: EventAccess,
): Promise<InvitationCardRecipient[]> {
  const rows = await db
    .select({
      registrationId: registrations.id,
      participantName: participants.name,
      participantEmail: participants.email,
      registrationNumber: registrations.registrationNumber,
      qrActive: sql<boolean>`exists (
        select 1 from participant_qr_tokens
        where participant_qr_tokens.registration_id = ${registrations.id}
          and participant_qr_tokens.revoked_at is null
      )`,
    })
    .from(registrations)
    .innerJoin(participants, eq(registrations.participantId, participants.id))
    .where(and(eq(registrations.eventId, access.event.id), eq(registrations.status, 'confirmed')))
    .orderBy(participants.name);

  return rows.map((row) => ({ ...row, qrActive: Boolean(row.qrActive) }));
}

export async function getInvitationCardData(
  access: EventAccess,
  registrationId: string,
): Promise<InvitationCardData> {
  const settings = await getInvitationCardSettings(access.event.id);

  if (!settings.templateUrl) {
    throw new ConflictError(
      'INVITATION_CARD_NOT_CONFIGURED',
      'Template kartu undangan belum diunggah.',
    );
  }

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
      'Kartu undangan hanya tersedia untuk peserta confirmed.',
    );
  }

  const qr = await getRegistrationQr(row.registration.id);

  return {
    participantName: row.participant.name,
    registrationNumber: row.registration.registrationNumber,
    eventName: access.event.name,
    eventStartsAt: access.event.startsAt.toISOString(),
    timezone: access.event.timezone,
    location: eventLocation(access.event),
    qrImageDataUrl: qr.qrImageDataUrl,
    templateUrl: settings.templateUrl,
    orientation: settings.orientation,
    showText: settings.showText,
    accentColor: settings.accentColor,
    panelColor: settings.panelColor,
    textColor: settings.textColor,
    heading: settings.heading,
    panelPosition: settings.panelPosition,
    panelCustomY: settings.panelCustomY,
    qrPosition: settings.qrPosition,
    qrVerticalPosition: settings.qrVerticalPosition,
    qrCustomY: settings.qrCustomY,
  };
}
