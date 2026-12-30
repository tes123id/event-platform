import { z } from 'zod';

export const CARD_HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export const cardHexColorSchema = z
  .string()
  .trim()
  .regex(CARD_HEX_COLOR_PATTERN, 'Warna harus berformat hex #RRGGBB.')
  .transform((value) => value.toLowerCase());

export const INVITATION_CARD_VERTICAL_POSITIONS = ['top', 'center', 'bottom', 'custom'] as const;
export const invitationCardVerticalPositionSchema = z.enum(INVITATION_CARD_VERTICAL_POSITIONS);
export type InvitationCardVerticalPosition = z.infer<typeof invitationCardVerticalPositionSchema>;

export const invitationCardPanelPositionSchema = invitationCardVerticalPositionSchema;
export type InvitationCardPanelPosition = InvitationCardVerticalPosition;

export const invitationCardQrVerticalPositionSchema = invitationCardVerticalPositionSchema;
export type InvitationCardQrVerticalPosition = InvitationCardVerticalPosition;

export const invitationCardCustomYPositionSchema = z.number().min(0).max(100);

export const INVITATION_CARD_QR_POSITIONS = ['left', 'right'] as const;
export const invitationCardQrPositionSchema = z.enum(INVITATION_CARD_QR_POSITIONS);
export type InvitationCardQrPosition = z.infer<typeof invitationCardQrPositionSchema>;
