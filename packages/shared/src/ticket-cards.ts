import { z } from 'zod';
import { cardHexColorSchema } from './card-style';

export const ticketCardSettingsSchema = z.object({
  backgroundImageUrl: z.string().nullable(),
  headerImageUrl: z.string().nullable(),
  accentColor: cardHexColorSchema,
  showHeaderText: z.boolean(),
});

export type TicketCardSettings = z.infer<typeof ticketCardSettingsSchema>;

export const updateTicketCardSettingsSchema = z
  .object({
    accentColor: cardHexColorSchema.optional(),
    showHeaderText: z.boolean().optional(),
  })
  .refine((value) => value.accentColor !== undefined || value.showHeaderText !== undefined, {
    message: 'Minimal satu pengaturan tiket harus diisi.',
  });

export type UpdateTicketCardSettingsRequest = z.infer<typeof updateTicketCardSettingsSchema>;

export const ticketCardDataSchema = z.object({
  participantName: z.string(),
  registrationNumber: z.string(),
  eventName: z.string(),
  eventStartsAt: z.string(),
  timezone: z.string(),
  location: z.string().nullable(),
  qrImageDataUrl: z.string(),
  backgroundImageUrl: z.string().nullable(),
  headerImageUrl: z.string().nullable(),
  accentColor: cardHexColorSchema,
  showHeaderText: z.boolean(),
});

export type TicketCardData = z.infer<typeof ticketCardDataSchema>;
