import { z } from 'zod';

export const BATCH_DOWNLOAD_JOB_TYPES = ['ticket', 'qr', 'invitation-card'] as const;
export const batchDownloadJobTypeSchema = z.enum(BATCH_DOWNLOAD_JOB_TYPES);
export type BatchDownloadJobType = z.infer<typeof batchDownloadJobTypeSchema>;

export const BATCH_DOWNLOAD_JOB_STATUSES = [
  'pending',
  'processing',
  'completed',
  'failed',
  'cancelled',
] as const;
export const batchDownloadJobStatusSchema = z.enum(BATCH_DOWNLOAD_JOB_STATUSES);
export type BatchDownloadJobStatus = z.infer<typeof batchDownloadJobStatusSchema>;

export const createBatchDownloadJobSchema = z.object({
  type: batchDownloadJobTypeSchema,
});

export type CreateBatchDownloadJobRequest = z.infer<typeof createBatchDownloadJobSchema>;

export const batchDownloadJobSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  type: batchDownloadJobTypeSchema,
  status: batchDownloadJobStatusSchema,
  totalCount: z.number().int().nonnegative(),
  processedCount: z.number().int().nonnegative(),
  failedCount: z.number().int().nonnegative(),
  filename: z.string().nullable(),
  errorMessage: z.string().nullable(),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  expiresAt: z.string(),
});

export type BatchDownloadJob = z.infer<typeof batchDownloadJobSchema>;
