import { z } from 'zod';
import { ticketCardSettingsSchema } from './ticket-cards';
import {
  IMPORT_ROW_STATUSES,
  IMPORT_STATUSES,
  REGISTRATION_SOURCES,
  REGISTRATION_STATUSES,
} from './constants';
import { eventCustomFieldSchema, eventSessionSchema } from './events';

export const registrationStatusSchema = z.enum(REGISTRATION_STATUSES);
export const registrationSourceSchema = z.enum(REGISTRATION_SOURCES);
export const importStatusSchema = z.enum(IMPORT_STATUSES);
export const importRowStatusSchema = z.enum(IMPORT_ROW_STATUSES);

export const registrationRowSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  participantId: z.string(),
  registrationNumber: z.string(),
  participantName: z.string(),
  participantEmail: z.string().nullable(),
  participantPhone: z.string().nullable(),
  participantInstitution: z.string().nullable(),
  source: registrationSourceSchema,
  status: registrationStatusSchema,
  registeredAt: z.string(),
  confirmedAt: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
  rejectionReason: z.string().nullable(),
  qrActive: z.boolean(),
});

export type RegistrationRow = z.infer<typeof registrationRowSchema>;

export const registrationAnswerSchema = z.object({
  customFieldId: z.string(),
  fieldKey: z.string(),
  label: z.string(),
  fieldType: z.string(),
  value: z.unknown(),
});

export type RegistrationAnswer = z.infer<typeof registrationAnswerSchema>;

export const attendanceHistoryItemSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  sessionName: z.string(),
  checkedInAt: z.string(),
  method: z.string(),
});

export const registrationDetailSchema = registrationRowSchema.extend({
  answers: z.array(registrationAnswerSchema),
  attendanceHistory: z.array(attendanceHistoryItemSchema),
});

export type RegistrationDetail = z.infer<typeof registrationDetailSchema>;

const optionalTrimmedString = (schema: z.ZodString) =>
  z.preprocess((value) => {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }
    return value;
  }, schema.optional());

export const manualParticipantRequestSchema = z.object({
  name: z.string().trim().min(2).max(150),
  email: optionalTrimmedString(z.string().toLowerCase().email()),
  phone: optionalTrimmedString(z.string().max(40)),
  institution: optionalTrimmedString(z.string().max(150)),
  status: z.enum(['pending', 'confirmed']).default('confirmed'),
  sendTicket: z.boolean().default(true),
  answers: z
    .array(
      z.object({
        customFieldId: z.string().min(1),
        value: z.unknown(),
      }),
    )
    .optional(),
});

export type ManualParticipantRequest = z.infer<typeof manualParticipantRequestSchema>;

export const updateParticipantRequestSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  email: z.string().trim().toLowerCase().email().nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  institution: z.string().trim().max(150).nullable().optional(),
});

export type UpdateParticipantRequest = z.infer<typeof updateParticipantRequestSchema>;

export const registrationReasonSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export type RegistrationReason = z.infer<typeof registrationReasonSchema>;

export const bulkApproveRegistrationsRequestSchema = z.object({
  registrationIds: z.array(z.string().uuid()).min(1).max(50),
});

export const bulkRejectRegistrationsRequestSchema = bulkApproveRegistrationsRequestSchema.extend({
  reason: z.string().trim().min(3).max(500),
});

export const bulkRegistrationResultSchema = z.object({
  requested: z.number(),
  updated: z.number(),
  skipped: z.number(),
  failed: z.number(),
});

export type BulkApproveRegistrationsRequest = z.infer<typeof bulkApproveRegistrationsRequestSchema>;
export type BulkRejectRegistrationsRequest = z.infer<typeof bulkRejectRegistrationsRequestSchema>;
export type BulkRegistrationResult = z.infer<typeof bulkRegistrationResultSchema>;

export const importRowSchema = z.object({
  id: z.string(),
  rowNumber: z.number().int().positive(),
  rawData: z.record(z.string(), z.unknown()),
  normalizedData: z.record(z.string(), z.unknown()),
  errors: z.array(z.string()),
  status: importRowStatusSchema,
});

export type ImportRow = z.infer<typeof importRowSchema>;

export const importSummarySchema = z.object({
  id: z.string(),
  eventId: z.string(),
  filename: z.string(),
  status: importStatusSchema,
  totalRows: z.number().int().nonnegative(),
  validRows: z.number().int().nonnegative(),
  invalidRows: z.number().int().nonnegative(),
  duplicateRows: z.number().int().nonnegative(),
  createdRows: z.number().int().nonnegative(),
  errorSummary: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
  committedAt: z.string().nullable(),
});

export type ImportSummary = z.infer<typeof importSummarySchema>;

export const importDetailSchema = importSummarySchema.extend({
  rows: z.array(importRowSchema),
});

export type ImportDetail = z.infer<typeof importDetailSchema>;

export const commitParticipantImportRequestSchema = z.object({
  sendNotification: z.boolean().default(true),
});

export type CommitParticipantImportRequest = z.infer<typeof commitParticipantImportRequestSchema>;

export const publicTicketSchema = z.object({
  token: z.string(),
  ticketUrl: z.string(),
  qrImageDataUrl: z.string(),
  event: z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    timezone: z.string(),
    startsAt: z.string(),
    endsAt: z.string(),
    locationName: z.string().nullable(),
  }),
  participant: z.object({
    name: z.string(),
  }),
  registrationNumber: z.string(),
  status: registrationStatusSchema,
  ticketCard: ticketCardSettingsSchema,
  sessions: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      startsAt: z.string(),
      endsAt: z.string(),
      location: z.string().nullable(),
    }),
  ),
});

export type PublicTicket = z.infer<typeof publicTicketSchema>;

export const registrationQrSchema = z.object({
  registrationId: z.string(),
  ticketUrl: z.string(),
  qrImageDataUrl: z.string(),
});

export type RegistrationQr = z.infer<typeof registrationQrSchema>;

export const participantQrBatchItemSchema = registrationQrSchema.extend({
  participantName: z.string(),
  registrationNumber: z.string(),
});

export type ParticipantQrBatchItem = z.infer<typeof participantQrBatchItemSchema>;

export const publicRegistrationStateSchema = z.object({
  open: z.boolean(),
  state: z.string(),
  message: z.string(),
  registeredCount: z.number().int().nonnegative(),
  capacity: z.number().int().nullable(),
  opensAt: z.string().nullable(),
  closesAt: z.string().nullable(),
});

export type PublicRegistrationState = z.infer<typeof publicRegistrationStateSchema>;

export const publicRegistrationFormSchema = z.object({
  event: z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    timezone: z.string(),
    startsAt: z.string(),
    endsAt: z.string(),
    locationName: z.string().nullable(),
  }),
  registration: publicRegistrationStateSchema,
  sessionRsvpEnabled: z.boolean(),
  sessions: z.array(eventSessionSchema),
  fields: z.array(eventCustomFieldSchema),
});

export type PublicRegistrationForm = z.infer<typeof publicRegistrationFormSchema>;

export const publicRegistrationRequestSchema = z.object({
  name: z.string().trim().min(2).max(150),
  email: z.string().trim().toLowerCase().email(),
  phone: z.string().trim().max(40).optional(),
  institution: z.string().trim().max(150).optional(),
  answers: z
    .array(
      z.object({
        customFieldId: z.string().min(1),
        value: z.unknown(),
      }),
    )
    .optional(),
  consentAccepted: z.literal(true),
  website: z.string().max(200).optional(),
  captchaToken: z.string().max(4096).optional(),
  sessionIds: z.array(z.string().uuid()).max(20).optional(),
});

export type PublicRegistrationRequest = z.infer<typeof publicRegistrationRequestSchema>;

export const publicRegistrationResultSchema = z.object({
  event: z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    timezone: z.string(),
  }),
  registrationNumber: z.string(),
  status: registrationStatusSchema,
  ticketUrl: z.string().nullable(),
  message: z.string(),
});

export type PublicRegistrationResult = z.infer<typeof publicRegistrationResultSchema>;

export const publicRegistrationLookupRequestSchema = z.object({
  registrationNumber: z.string().trim().min(1).max(80),
  contact: z.string().trim().min(3).max(200),
});

export type PublicRegistrationLookupRequest = z.infer<typeof publicRegistrationLookupRequestSchema>;

export const publicRegistrationLookupResultSchema = z.object({
  registrationNumber: z.string(),
  status: registrationStatusSchema,
  event: z.object({
    name: z.string(),
    slug: z.string(),
  }),
  ticketUrl: z.string().nullable(),
});

export type PublicRegistrationLookupResult = z.infer<typeof publicRegistrationLookupResultSchema>;
