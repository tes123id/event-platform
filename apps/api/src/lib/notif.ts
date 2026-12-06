import { NotifApiError, NotifClient, type Session } from '@tes123id/notif-sdk';
import { AppError } from './app-error';
import { env } from '../config/env';
import { logger } from './logger';

let client: NotifClient | null = null;

export function isNotifConfigured(): boolean {
  return Boolean(env.NOTIF_API_URL && env.NOTIF_API_KEY);
}

export function getNotifClient(): NotifClient | null {
  if (!isNotifConfigured()) {
    return null;
  }

  if (!client) {
    client = new NotifClient({
      baseUrl: env.NOTIF_API_URL!,
      apiKey: env.NOTIF_API_KEY!,
    });
  }

  return client;
}

export async function listNotifSessions(): Promise<Session[]> {
  const notif = getNotifClient();

  if (!notif) {
    return [];
  }

  try {
    return await notif.listSessions();
  } catch (error) {
    logger.error(
      {
        err: error,
        status: error instanceof NotifApiError ? error.status : undefined,
      },
      'notif_list_sessions_failed',
    );
    throw new AppError(502, 'NOTIF_UNAVAILABLE', 'Gagal mengambil session dari Notif System.');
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
    await notif.send({
      ...(input.sessionId ? { sessionId: input.sessionId } : { channel: 'EMAIL' }),
      target: input.to,
      subject: input.subject,
      message: input.text,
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
        status: error instanceof NotifApiError ? error.status : undefined,
      },
      'email_send_failed',
    );
    return false;
  }
}
