import { z } from 'zod';

export const ANNOUNCEMENT_AUDIENCES = ['confirmed', 'pending', 'checked_in'] as const;

export const announcementAudienceSchema = z.enum(ANNOUNCEMENT_AUDIENCES);
export type AnnouncementAudience = z.infer<typeof announcementAudienceSchema>;

export const ANNOUNCEMENT_CHANNELS = ['email', 'whatsapp'] as const;

export const announcementChannelSchema = z.enum(ANNOUNCEMENT_CHANNELS);
export type AnnouncementChannel = z.infer<typeof announcementChannelSchema>;

export const eventAnnouncementRequestSchema = z.object({
  subject: z.string().trim().min(3, 'Subjek minimal 3 karakter.').max(150),
  message: z.string().trim().min(10, 'Pesan minimal 10 karakter.').max(5000),
  audience: announcementAudienceSchema,
  sessionId: z.string().uuid().nullable().optional(),
  channels: z.array(announcementChannelSchema).min(1).default(['email']),
});

export type EventAnnouncementRequest = z.infer<typeof eventAnnouncementRequestSchema>;

export const eventAnnouncementSchema = z.object({
  id: z.string(),
  subject: z.string(),
  message: z.string(),
  audience: announcementAudienceSchema,
  sessionId: z.string().nullable(),
  channels: z.array(announcementChannelSchema),
  recipientCount: z.number().int().nonnegative(),
  sentCount: z.number().int().nonnegative(),
  failedCount: z.number().int().nonnegative(),
  createdAt: z.string(),
  createdByName: z.string().nullable(),
});

export type EventAnnouncement = z.infer<typeof eventAnnouncementSchema>;
