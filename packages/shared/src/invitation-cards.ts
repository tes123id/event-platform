import { z } from 'zod';
import {
  cardHexColorSchema,
  invitationCardPanelPositionSchema,
  invitationCardQrPositionSchema,
} from './card-style';

export const INVITATION_CARD_ORIENTATIONS = ['portrait', 'landscape'] as const;

export const invitationCardOrientationSchema = z.enum(INVITATION_CARD_ORIENTATIONS);
export type InvitationCardOrientation = z.infer<typeof invitationCardOrientationSchema>;

export const INVITATION_CARD_TEMPLATE_SIZES: Record<
  InvitationCardOrientation,
  { width: number; height: number }
> = {
  portrait: { width: 1080, height: 1350 },
  landscape: { width: 1350, height: 1080 },
};

export const invitationCardSettingsSchema = z.object({
  orientation: invitationCardOrientationSchema,
  templateUrl: z.string().nullable(),
  accentColor: cardHexColorSchema,
  panelColor: cardHexColorSchema,
  textColor: cardHexColorSchema,
  heading: z.string(),
  panelPosition: invitationCardPanelPositionSchema,
  qrPosition: invitationCardQrPositionSchema,
});

export type InvitationCardSettings = z.infer<typeof invitationCardSettingsSchema>;

export const updateInvitationCardSettingsSchema = z
  .object({
    orientation: invitationCardOrientationSchema.optional(),
    accentColor: cardHexColorSchema.optional(),
    panelColor: cardHexColorSchema.optional(),
    textColor: cardHexColorSchema.optional(),
    heading: z.string().trim().min(1).max(60).optional(),
    panelPosition: invitationCardPanelPositionSchema.optional(),
    qrPosition: invitationCardQrPositionSchema.optional(),
  })
  .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
    message: 'Minimal satu pengaturan kartu harus diisi.',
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
  accentColor: cardHexColorSchema,
  panelColor: cardHexColorSchema,
  textColor: cardHexColorSchema,
  heading: z.string(),
  panelPosition: invitationCardPanelPositionSchema,
  qrPosition: invitationCardQrPositionSchema,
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
