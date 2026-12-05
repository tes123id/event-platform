import { z } from 'zod';

export const INVITATION_CARD_ORIENTATIONS = ['portrait', 'landscape'] as const;

export const invitationCardOrientationSchema = z.enum(INVITATION_CARD_ORIENTATIONS);
export type InvitationCardOrientation = z.infer<typeof invitationCardOrientationSchema>;

export const invitationCardSettingsSchema = z.object({
  orientation: invitationCardOrientationSchema,
  templateUrl: z.string().nullable(),
});

export type InvitationCardSettings = z.infer<typeof invitationCardSettingsSchema>;

export const updateInvitationCardSettingsSchema = z.object({
  orientation: invitationCardOrientationSchema,
});

export type UpdateInvitationCardSettingsRequest = z.infer<
  typeof updateInvitationCardSettingsSchema
>;

export const invitationCardDataSchema = z.object({
  participantName: z.string(),
  registrationNumber: z.string(),
  eventName: z.string(),
  eventStartsAt: z.string(),
  timezone: z.string(),
  location: z.string(),
  qrImageDataUrl: z.string(),
  templateUrl: z.string(),
  orientation: invitationCardOrientationSchema,
});

export type InvitationCardData = z.infer<typeof invitationCardDataSchema>;

export const invitationCardRecipientSchema = z.object({
  registrationId: z.string(),
  participantName: z.string(),
  participantEmail: z.string().nullable(),
  registrationNumber: z.string(),
  qrActive: z.boolean(),
});

export type InvitationCardRecipient = z.infer<typeof invitationCardRecipientSchema>;
