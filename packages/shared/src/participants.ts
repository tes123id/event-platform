import { z } from 'zod';

export const organizationParticipantSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  institution: z.string().nullable(),
  registrationCount: z.number().int().nonnegative(),
  createdAt: z.string(),
});

export type OrganizationParticipant = z.infer<typeof organizationParticipantSchema>;

export const participantMergeRequestSchema = z.object({
  sourceParticipantId: z.string().uuid(),
  targetParticipantId: z.string().uuid(),
});

export type ParticipantMergeRequest = z.infer<typeof participantMergeRequestSchema>;
