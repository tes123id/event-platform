import type { RegistrationStatus } from '@event-platform/shared';
import { NotifApiError } from '@tes123id/notif-sdk';
import { env } from '../config/env';
import { getPlatformSettings } from '../modules/admin/platform-settings.service';
import { logger } from './logger';
import { getNotifClient, isNotifConfigured } from './notif';

const WHATSAPP_MESSAGE_LIMIT = 4000;

export function isWhatsAppConfigured(): boolean {
  return isNotifConfigured();
}

export async function isWhatsAppEnabled(): Promise<boolean> {
  if (!isWhatsAppConfigured()) {
    return false;
  }

  try {
    const settings = await getPlatformSettings();
    return settings.whatsappEnabled;
  } catch (error) {
    logger.error({ err: error }, 'whatsapp_settings_read_failed');
    return false;
  }
}

export function normalizeWhatsAppTarget(phone: string | null | undefined): string | null {
  if (!phone) {
    return null;
  }

  const trimmed = phone.trim();
  const hadInternationalPrefix = trimmed.startsWith('+');
  let digits = trimmed.replace(/\D/g, '');
  const countryCode = env.WHATSAPP_DEFAULT_COUNTRY_CODE;

  if (digits.startsWith('0')) {
    digits = `${countryCode}${digits.slice(1)}`;
  } else if (!hadInternationalPrefix && !digits.startsWith(countryCode) && digits.length <= 12) {
    digits = `${countryCode}${digits}`;
  }

  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

function clampMessage(message: string): string {
  if (message.length <= WHATSAPP_MESSAGE_LIMIT) {
    return message;
  }

  return `${message.slice(0, WHATSAPP_MESSAGE_LIMIT - 1)}…`;
}

function formatEventDate(startsAt: Date, timezone: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: timezone,
  }).format(startsAt);
}

export async function sendWhatsAppMessage(input: {
  to: string;
  message: string;
}): Promise<boolean> {
  if (!isWhatsAppConfigured()) {
    return false;
  }

  let sessionId = '';

  try {
    const settings = await getPlatformSettings();

    if (!settings.whatsappEnabled) {
      return false;
    }

    sessionId = settings.whatsappSessionId;
  } catch (error) {
    logger.error({ err: error }, 'whatsapp_settings_read_failed');
    return false;
  }

  const target = normalizeWhatsAppTarget(input.to);
  const notif = getNotifClient();

  if (!target || !notif) {
    return false;
  }

  try {
    await notif.send({
      ...(sessionId ? { sessionId } : { channel: 'WHATSAPP' }),
      target,
      message: clampMessage(input.message),
    });
    return true;
  } catch (error) {
    logger.error(
      {
        err: error,
        target,
        status: error instanceof NotifApiError ? error.status : undefined,
      },
      'whatsapp_send_failed',
    );
    return false;
  }
}

export interface WhatsAppBulkEntry {
  to: string;
  message: string;
}

export interface WhatsAppBulkResult {
  sent: number;
  failed: number;
  skipped: number;
}

export async function sendWhatsAppBulk(entries: WhatsAppBulkEntry[]): Promise<WhatsAppBulkResult> {
  if (entries.length === 0) {
    return { sent: 0, failed: 0, skipped: 0 };
  }

  const notif = getNotifClient();

  if (!notif || !isWhatsAppConfigured()) {
    return { sent: 0, failed: 0, skipped: entries.length };
  }

  let sessionId = '';

  try {
    const settings = await getPlatformSettings();

    if (!settings.whatsappEnabled) {
      return { sent: 0, failed: 0, skipped: entries.length };
    }

    sessionId = settings.whatsappSessionId;
  } catch (error) {
    logger.error({ err: error }, 'whatsapp_settings_read_failed');
    return { sent: 0, failed: 0, skipped: entries.length };
  }

  const itemsByTarget = new Map<string, string>();
  let skipped = 0;

  for (const entry of entries) {
    const target = normalizeWhatsAppTarget(entry.to);

    if (!target || itemsByTarget.has(target)) {
      skipped += 1;
      continue;
    }

    itemsByTarget.set(target, clampMessage(entry.message));
  }

  if (itemsByTarget.size === 0) {
    return { sent: 0, failed: 0, skipped };
  }

  try {
    const result = await notif.sendBulk({
      ...(sessionId ? { sessionId } : { channel: 'WHATSAPP' }),
      items: [...itemsByTarget.entries()].map(([target, message]) => ({ target, message })),
    });

    return {
      sent: result.queued.length,
      failed: result.failed.length,
      skipped,
    };
  } catch (error) {
    logger.error(
      {
        err: error,
        count: itemsByTarget.size,
        status: error instanceof NotifApiError ? error.status : undefined,
      },
      'whatsapp_bulk_send_failed',
    );

    return { sent: 0, failed: itemsByTarget.size, skipped };
  }
}

export function registrationWhatsAppMessage(input: {
  participantName: string;
  eventName: string;
  eventStartsAt: Date;
  timezone: string;
  registrationNumber: string;
  status: RegistrationStatus;
  ticketUrl?: string | null;
  reason?: string | null;
}): string {
  const eventDate = formatEventDate(input.eventStartsAt, input.timezone);
  const reason =
    input.reason && (input.status === 'rejected' || input.status === 'cancelled')
      ? `\nAlasan: ${input.reason}`
      : '';

  switch (input.status) {
    case 'confirmed':
      return [
        `Halo ${input.participantName},`,
        '',
        `Registrasi Anda untuk *${input.eventName}* sudah dikonfirmasi.`,
        `No. registrasi: ${input.registrationNumber}`,
        `Jadwal: ${eventDate}`,
        ...(input.ticketUrl ? [`Tiket digital: ${input.ticketUrl}`] : []),
        '',
        'Simpan pesan ini sebagai bukti registrasi.',
      ].join('\n');
    case 'pending':
      return [
        `Halo ${input.participantName},`,
        '',
        `Registrasi Anda untuk *${input.eventName}* sudah diterima dan sedang menunggu persetujuan penyelenggara.`,
        `No. registrasi: ${input.registrationNumber}`,
        `Jadwal: ${eventDate}`,
      ].join('\n');
    case 'waitlisted':
      return [
        `Halo ${input.participantName},`,
        '',
        `Kuota *${input.eventName}* saat ini penuh. Registrasi Anda masuk daftar tunggu dan akan dihubungi jika slot tersedia.`,
        `No. registrasi: ${input.registrationNumber}`,
      ].join('\n');
    case 'rejected':
      return [
        `Halo ${input.participantName},`,
        '',
        `Registrasi Anda untuk *${input.eventName}* belum dapat disetujui.${reason}`,
        `No. registrasi: ${input.registrationNumber}`,
        '',
        'Hubungi penyelenggara event jika Anda membutuhkan klarifikasi.',
      ].join('\n');
    case 'cancelled':
      return [
        `Halo ${input.participantName},`,
        '',
        `Registrasi Anda untuk *${input.eventName}* telah dibatalkan.${reason}`,
        `No. registrasi: ${input.registrationNumber}`,
        '',
        'Hubungi penyelenggara event jika Anda membutuhkan klarifikasi.',
      ].join('\n');
  }
}

export function announcementWhatsAppMessage(input: {
  participantName: string;
  eventName: string;
  subject: string;
  message: string;
}): string {
  return [
    `Halo ${input.participantName},`,
    '',
    `*${input.subject}*`,
    '',
    input.message,
    '',
    `Event: ${input.eventName}`,
  ].join('\n');
}

export function certificateWhatsAppMessage(input: {
  participantName: string;
  eventName: string;
  certificateTitle: string;
  certificateUrl: string;
}): string {
  return [
    `Halo ${input.participantName},`,
    '',
    `*${input.certificateTitle}* untuk event *${input.eventName}* sudah tersedia.`,
    `Buka sertifikat: ${input.certificateUrl}`,
    '',
    'Simpan tautan ini untuk mengunduh atau mencetak sertifikat Anda.',
  ].join('\n');
}
