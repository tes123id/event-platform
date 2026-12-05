import { z } from 'zod';

export const EXPORT_JOB_TYPES = ['admin_report', 'audit_log'] as const;
export const EXPORT_JOB_STATUSES = ['pending', 'processing', 'completed', 'failed'] as const;

export const exportJobRequestSchema = z.object({
  type: z.enum(EXPORT_JOB_TYPES),
  format: z.enum(['csv', 'xlsx']),
  filters: z
    .object({
      search: z.string().trim().max(160).optional(),
      action: z.string().trim().max(120).optional(),
      entityType: z.string().trim().max(80).optional(),
      organizationId: z.string().uuid().optional(),
      dateFrom: z.string().trim().max(10).optional(),
      dateTo: z.string().trim().max(10).optional(),
    })
    .default({}),
});

export type ExportJobRequest = z.infer<typeof exportJobRequestSchema>;
export type ExportJobType = (typeof EXPORT_JOB_TYPES)[number];
export type ExportJobStatus = (typeof EXPORT_JOB_STATUSES)[number];

export const exportJobSchema = z.object({
  id: z.string(),
  type: z.enum(EXPORT_JOB_TYPES),
  format: z.enum(['csv', 'xlsx']),
  status: z.enum(EXPORT_JOB_STATUSES),
  filename: z.string().nullable(),
  errorMessage: z.string().nullable(),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
});

export type ExportJob = z.infer<typeof exportJobSchema>;
