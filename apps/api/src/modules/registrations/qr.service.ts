import type { PublicTicket } from '@event-platform/shared';
import { and, eq, isNull, ne } from 'drizzle-orm';
import QRCode from 'qrcode';
import { env } from '../../config/env';
import { db } from '../../db/client';
import {
  eventSessions,
  events,
  participantQrTokens,
  participants,
  registrations,
} from '../../db/schema';
import { AppError, NotFoundError } from '../../lib/app-error';
import { decryptToken, encryptToken, generateOpaqueToken, hmacSha256Hex } from '../../lib/crypto';
import { getTicketCardSettings } from '../ticket-cards/ticket-card-settings';

export interface QrPayload {
  token: string;
  tokenHash: string;
  tokenEncrypted: string;
  ticketUrl: string;
}

export function generateQrPayload(): QrPayload {
  const token = generateOpaqueToken();
  return {
    token,
    tokenHash: hmacSha256Hex(token),
    tokenEncrypted: encryptToken(token),
    ticketUrl: `${env.APP_URL}/q/${token}`,
  };
}

export async function qrImageDataUrl(ticketUrl: string): Promise<string> {
  return QRCode.toDataURL(ticketUrl, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 360,
  });
}

export async function getActiveTicketUrl(registrationId: string): Promise<string | null> {
  const rows = await db
    .select({ tokenEncrypted: participantQrTokens.tokenEncrypted })
    .from(participantQrTokens)
    .where(
      and(
        eq(participantQrTokens.registrationId, registrationId),
        isNull(participantQrTokens.revokedAt),
      ),
    )
    .limit(1);
  const tokenRow = rows[0];

  if (!tokenRow?.tokenEncrypted) {
    return null;
  }

  const token = decryptToken(tokenRow.tokenEncrypted);
  return `${env.APP_URL}/q/${token}`;
}

export async function getRegistrationQr(registrationId: string) {
  const rows = await db
    .select()
    .from(participantQrTokens)
    .where(
      and(
        eq(participantQrTokens.registrationId, registrationId),
        isNull(participantQrTokens.revokedAt),
      ),
    )
    .limit(1);
  const tokenRow = rows[0];

  if (!tokenRow || !tokenRow.tokenEncrypted) {
    throw new AppError(404, 'QR_NOT_ISSUED', 'QR belum diterbitkan untuk registrasi ini.');
  }

  const token = decryptToken(tokenRow.tokenEncrypted);
  const ticketUrl = `${env.APP_URL}/q/${token}`;

  return {
    registrationId,
    ticketUrl,
    qrImageDataUrl: await qrImageDataUrl(ticketUrl),
  };
}

export async function getPublicTicket(token: string): Promise<PublicTicket> {
  const tokenHash = hmacSha256Hex(token);
  const rows = await db
    .select({
      tokenRow: participantQrTokens,
      registration: registrations,
      participant: participants,
      event: events,
    })
    .from(participantQrTokens)
    .innerJoin(registrations, eq(participantQrTokens.registrationId, registrations.id))
    .innerJoin(participants, eq(registrations.participantId, participants.id))
    .innerJoin(events, eq(registrations.eventId, events.id))
    .where(eq(participantQrTokens.tokenHash, tokenHash))
    .limit(1);

  const row = rows[0];

  if (!row) {
    throw new NotFoundError('Tiket tidak ditemukan.');
  }

  if (row.tokenRow.revokedAt) {
    throw new AppError(410, 'QR_REVOKED', 'QR tiket sudah dicabut.');
  }

  if (row.registration.status !== 'confirmed') {
    throw new AppError(
      409,
      'REGISTRATION_NOT_ELIGIBLE',
      'Registrasi belum memenuhi syarat untuk tiket.',
    );
  }

  const sessionRows = await db
    .select({
      id: eventSessions.id,
      name: eventSessions.name,
      startsAt: eventSessions.startsAt,
      endsAt: eventSessions.endsAt,
      location: eventSessions.location,
    })
    .from(eventSessions)
    .where(and(eq(eventSessions.eventId, row.event.id), ne(eventSessions.status, 'archived')))
    .orderBy(eventSessions.sortOrder, eventSessions.startsAt);

  const ticketUrl = `${env.APP_URL}/q/${token}`;
  const [qrDataUrl, ticketCard] = await Promise.all([
    qrImageDataUrl(ticketUrl),
    getTicketCardSettings(row.event.id),
  ]);

  return {
    token,
    ticketUrl,
    qrImageDataUrl: qrDataUrl,
    ticketCard,
    event: {
      id: row.event.id,
      name: row.event.name,
      slug: row.event.slug,
      timezone: row.event.timezone,
      startsAt: row.event.startsAt.toISOString(),
      endsAt: row.event.endsAt.toISOString(),
      locationName: row.event.locationName,
    },
    participant: {
      name: row.participant.name,
    },
    registrationNumber: row.registration.registrationNumber,
    status: row.registration.status,
    sessions: sessionRows.map((session) => ({
      id: session.id,
      name: session.name,
      startsAt: session.startsAt.toISOString(),
      endsAt: session.endsAt.toISOString(),
      location: session.location,
    })),
  };
}
