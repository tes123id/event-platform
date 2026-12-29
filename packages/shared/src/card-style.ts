import { z } from 'zod';

export const CARD_HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export const cardHexColorSchema = z
  .string()
  .trim()
  .regex(CARD_HEX_COLOR_PATTERN, 'Warna harus berformat hex #RRGGBB.')
  .transform((value) => value.toLowerCase());

export const INVITATION_CARD_PANEL_POSITIONS = ['top', 'bottom'] as const;
export const invitationCardPanelPositionSchema = z.enum(INVITATION_CARD_PANEL_POSITIONS);
export type InvitationCardPanelPosition = z.infer<typeof invitationCardPanelPositionSchema>;

export const INVITATION_CARD_QR_POSITIONS = ['left', 'right'] as const;
export const invitationCardQrPositionSchema = z.enum(INVITATION_CARD_QR_POSITIONS);
export type InvitationCardQrPosition = z.infer<typeof invitationCardQrPositionSchema>;
