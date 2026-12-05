import { z } from 'zod';

export const CERTIFICATE_REQUIREMENTS = ['any_attendance', 'all_required_sessions'] as const;

export const certificateRequirementSchema = z.enum(CERTIFICATE_REQUIREMENTS);
export type CertificateRequirement = z.infer<typeof certificateRequirementSchema>;

export const eventCertificateSettingsSchema = z.object({
  enabled: z.boolean(),
  title: z.string().trim().min(2).max(150),
  signatoryName: z.string().trim().max(120),
  signatoryRole: z.string().trim().max(120),
  requirement: certificateRequirementSchema,
});

export type EventCertificateSettings = z.infer<typeof eventCertificateSettingsSchema>;

export const eventCertificateSchema = z.object({
  id: z.string(),
  registrationId: z.string(),
  code: z.string(),
  participantName: z.string(),
  participantEmail: z.string().nullable(),
  registrationNumber: z.string(),
  title: z.string(),
  issuedAt: z.string(),
  revokedAt: z.string().nullable(),
  revocationReason: z.string().nullable(),
});

export type EventCertificate = z.infer<typeof eventCertificateSchema>;

export const certificateCandidateSchema = z.object({
  registrationId: z.string(),
  participantName: z.string(),
  participantEmail: z.string().nullable(),
  participantPhone: z.string().nullable(),
  registrationNumber: z.string(),
  attendedSessions: z.number().int().nonnegative(),
  requiredSessions: z.number().int().nonnegative(),
  eligible: z.boolean(),
  certificate: eventCertificateSchema.nullable(),
});

export type CertificateCandidate = z.infer<typeof certificateCandidateSchema>;

export const certificateDashboardSchema = z.object({
  settings: eventCertificateSettingsSchema,
  candidates: z.array(certificateCandidateSchema),
  summary: z.object({
    confirmed: z.number().int().nonnegative(),
    eligible: z.number().int().nonnegative(),
    issued: z.number().int().nonnegative(),
    revoked: z.number().int().nonnegative(),
  }),
});

export type CertificateDashboard = z.infer<typeof certificateDashboardSchema>;

export const issueCertificatesRequestSchema = z.object({
  registrationIds: z.array(z.string().uuid()).min(1).max(50),
});

export type IssueCertificatesRequest = z.infer<typeof issueCertificatesRequestSchema>;

export const issueCertificatesResultSchema = z.object({
  requested: z.number().int().nonnegative(),
  issued: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
});

export type IssueCertificatesResult = z.infer<typeof issueCertificatesResultSchema>;

export const publicCertificateSchema = z.object({
  code: z.string(),
  participantName: z.string(),
  eventName: z.string(),
  eventStartsAt: z.string(),
  eventTimezone: z.string(),
  organizationName: z.string(),
  title: z.string(),
  signatoryName: z.string(),
  signatoryRole: z.string(),
  issuedAt: z.string(),
  status: z.enum(['valid', 'revoked']),
  revokedAt: z.string().nullable(),
  revocationReason: z.string().nullable(),
});

export type PublicCertificate = z.infer<typeof publicCertificateSchema>;
