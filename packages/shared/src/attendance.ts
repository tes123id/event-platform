import { z } from 'zod';
import { ATTENDANCE_METHODS } from './constants';

export const attendanceVerifyRequestSchema = z.object({
  sessionId: z.string().min(1),
  qrToken: z.string().min(1),
});

export type AttendanceVerifyRequest = z.infer<typeof attendanceVerifyRequestSchema>;

export const attendancePreviewRequestSchema = attendanceVerifyRequestSchema;

export type AttendancePreviewRequest = z.infer<typeof attendancePreviewRequestSchema>;

export const attendancePreviewSchema = z.object({
  status: z.enum(['ready', 'already_checked_in']),
  registrationId: z.string(),
  participant: z.object({
    name: z.string(),
    registrationNumber: z.string(),
    email: z.string().nullable(),
  }),
  session: z.object({
    id: z.string(),
    name: z.string(),
  }),
  checkedInAt: z.string().nullable(),
});

export type AttendancePreview = z.infer<typeof attendancePreviewSchema>;

export const attendanceManualRequestSchema = z.object({
  sessionId: z.string().min(1),
  registrationId: z.string().min(1),
  notes: z.string().trim().max(500).optional(),
});

export type AttendanceManualRequest = z.infer<typeof attendanceManualRequestSchema>;

export const attendanceResultSchema = z.object({
  status: z.literal('checked_in'),
  participant: z.object({
    name: z.string(),
    registrationNumber: z.string(),
  }),
  session: z.object({
    id: z.string(),
    name: z.string(),
  }),
  checkedInAt: z.string(),
});

export type AttendanceResult = z.infer<typeof attendanceResultSchema>;

export const attendanceRowSchema = z.object({
  id: z.string(),
  registrationId: z.string(),
  registrationNumber: z.string(),
  participantName: z.string(),
  checkedInAt: z.string(),
  method: z.enum(ATTENDANCE_METHODS),
  notes: z.string().nullable(),
  operatorName: z.string().nullable(),
  revokedAt: z.string().nullable(),
});

export type AttendanceRow = z.infer<typeof attendanceRowSchema>;

export const attendanceSearchRowSchema = z.object({
  registrationId: z.string(),
  registrationNumber: z.string(),
  participantName: z.string(),
  participantEmail: z.string().nullable(),
  status: z.string(),
  checkedInAt: z.string().nullable(),
});

export type AttendanceSearchRow = z.infer<typeof attendanceSearchRowSchema>;

export const operatorSessionSchema = z.object({
  id: z.string(),
  name: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  status: z.string(),
  checkinOpensAt: z.string().nullable(),
  checkinClosesAt: z.string().nullable(),
});

export const operatorEventSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  name: z.string(),
  slug: z.string(),
  status: z.string(),
  timezone: z.string(),
  sessions: z.array(operatorSessionSchema),
});

export type OperatorEvent = z.infer<typeof operatorEventSchema>;

export const operatorContextSchema = z.object({
  events: z.array(operatorEventSchema),
});

export type OperatorContext = z.infer<typeof operatorContextSchema>;

export const attendanceRevokeRequestSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export type AttendanceRevokeRequest = z.infer<typeof attendanceRevokeRequestSchema>;
