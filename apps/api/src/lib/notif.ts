import type { NotificationSession } from '@event-platform/shared';
import {
  NotificationApiError,
  Tes123Notification,
  type Connection,
} from '@tes123.id/notification-sdk';
import { AppError } from './app-error';
import { env } from '../config/env';
import { logger } from './logger';

let client: Tes123Notification | null = null;

export function isNotifConfigured(): boolean {
  return Boolean(env.NOTIF_API_URL && env.NOTIF_API_KEY);
}

export function getNotifClient(): Tes123Notification | null {
  if (!isNotifConfigured()) {
    return null;
  }

  if (!client) {
    client = new Tes123Notification({
      baseUrl: env.NOTIF_API_URL!,
      apiKey: env.NOTIF_API_KEY!,
    });
  }

  return client;
}

function mapConnectionChannel(channel: string): NotificationSession['channel'] | null {
  switch (channel.toLowerCase()) {
    case 'email':
      return 'EMAIL';
    case 'whatsapp':
      return 'WHATSAPP';
    case 'telegram':
      return 'TELEGRAM';
    case 'push':
    case 'fcm':
      return 'FCM';
    default:
      return null;
  }
}

function mapConnectionStatus(connection: Connection): NotificationSession['status'] {
  if (!connection.status) {
    return 'DISCONNECTED';
  }

  if (connection.channel.toLowerCase() !== 'whatsapp') {
    return 'CONNECTED';
  }

  const whatsapp = connection.whatsapp as { status?: string } | undefined;

  switch (whatsapp?.status?.toLowerCase()) {
    case 'connected':
      return 'CONNECTED';
    case 'qr':
      return 'QR_PENDING';
    case 'error':
      return 'ERROR';
    case 'disconnected':
    case 'logged_out':
      return 'DISCONNECTED';
    default:
      return 'INIT';
  }
}

function connectionIdentifier(connection: Connection): string | null {
  const config = (connection.config ?? {}) as Record<string, unknown>;
  const whatsapp = connection.whatsapp as
    | { me?: { id?: string } | string | null }
    | undefined;
  const candidates = [
    config.from,
    config.user,
    config.device_name,
    typeof whatsapp?.me === 'string' ? whatsapp.me : whatsapp?.me?.id,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate;
    }
  }

  return null;
}

function connectionLastConnected(connection: Connection): string | null {
  const whatsapp = connection.whatsapp as { connected_at?: string | null } | undefined;
  return typeof whatsapp?.connected_at === 'string' ? whatsapp.connected_at : null;
}

export async function listNotifSessions(): Promise<NotificationSession[]> {
  const notif = getNotifClient();

  if (!notif) {
    return [];
  }

  try {
    const connections = await notif.listConnections();

    return connections.flatMap((connection) => {
      const channel = mapConnectionChannel(connection.channel);

      if (!channel) {
        return [];
      }

      return [
        {
          id: connection.connection_id,
          name: connection.name,
          channel,
          status: mapConnectionStatus(connection),
          identifier: connectionIdentifier(connection),
          lastConnected: connectionLastConnected(connection),
        },
      ];
    });
  } catch (error) {
    logger.error(
      {
        err: error,
        status: error instanceof NotificationApiError ? error.status : undefined,
      },
      'notif_list_connections_failed',
    );
    throw new AppError(
      502,
      'NOTIF_UNAVAILABLE',
      'Gagal mengambil koneksi dari Notif System.',
    );
  }
}

export async function sendEmailNotification(input: {
  to: string;
  subject: string;
  text: string;
  html: string;
  sessionId?: string;
}): Promise<boolean> {
  const notif = getNotifClient();

  if (!notif) {
    logger.warn({ email: input.to, subject: input.subject }, 'notif_not_configured_email_not_sent');
    return false;
  }

  try {
    await notif.sendEmail({
      ...(input.sessionId ? { connectionId: input.sessionId } : {}),
      to: input.to,
      subject: input.subject,
      body: input.text,
      html: input.html,
    });
    logger.info({ email: input.to, subject: input.subject }, 'email_queued');
    return true;
  } catch (error) {
    logger.error(
      {
        err: error,
        email: input.to,
        subject: input.subject,
        status: error instanceof NotificationApiError ? error.status : undefined,
      },
      'email_send_failed',
    );
    return false;
  }
}
