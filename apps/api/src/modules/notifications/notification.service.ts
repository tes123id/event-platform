import type { AppNotification, NotificationListResult } from '@event-platform/shared';
import { and, count, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../../db/client';
import { notifications } from '../../db/schema';
import { NotFoundError } from '../../lib/app-error';
import { logger } from '../../lib/logger';

interface CreateNotificationInput {
  userId: string;
  type: string;
  title: string;
  message: string;
  url?: string | null;
}

type NotificationRow = typeof notifications.$inferSelect;

function toAppNotification(row: NotificationRow): AppNotification {
  const payload = row.payload as Record<string, unknown>;

  return {
    id: row.id,
    type: row.type,
    title: typeof payload.title === 'string' ? payload.title : 'Notifikasi',
    message: typeof payload.message === 'string' ? payload.message : '',
    url: typeof payload.url === 'string' && payload.url.length > 0 ? payload.url : null,
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createNotification(input: CreateNotificationInput): Promise<void> {
  try {
    await db.insert(notifications).values({
      userId: input.userId,
      type: input.type,
      payload: {
        title: input.title,
        message: input.message,
        url: input.url ?? null,
      },
    });
  } catch (error) {
    logger.error(
      { err: error, userId: input.userId, type: input.type },
      'notification_create_failed',
    );
  }
}

export async function listNotifications(
  userId: string,
  limit = 20,
): Promise<NotificationListResult> {
  const [rows, unreadRows] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(limit),
    db
      .select({ count: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt))),
  ]);

  return {
    items: rows.map(toAppNotification),
    unreadCount: Number(unreadRows[0]?.count ?? 0),
  };
}

export async function markNotificationRead(
  userId: string,
  notificationId: string,
): Promise<AppNotification> {
  const updatedRows = await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.id, notificationId),
        eq(notifications.userId, userId),
        isNull(notifications.readAt),
      ),
    )
    .returning();

  const updated = updatedRows[0];
  if (updated) {
    return toAppNotification(updated);
  }

  const rows = await db
    .select()
    .from(notifications)
    .where(and(eq(notifications.id, notificationId), eq(notifications.userId, userId)))
    .limit(1);
  const existing = rows[0];

  if (!existing) {
    throw new NotFoundError('Notifikasi tidak ditemukan.');
  }

  return toAppNotification(existing);
}

export async function markAllNotificationsRead(userId: string): Promise<number> {
  const rows = await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
    .returning({ id: notifications.id });

  return rows.length;
}
