import { z } from 'zod';

export const NOTIFICATION_TYPES = [
  'organization.invitation.received',
  'organization.invitation.accepted',
  'event.staff.assigned',
] as const;

export const notificationTypeSchema = z.enum(NOTIFICATION_TYPES);
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const appNotificationSchema = z.object({
  id: z.string(),
  type: z.string(),
  title: z.string(),
  message: z.string(),
  url: z.string().nullable(),
  readAt: z.string().nullable(),
  createdAt: z.string(),
});

export type AppNotification = z.infer<typeof appNotificationSchema>;

export interface NotificationListResult {
  items: AppNotification[];
  unreadCount: number;
}
