import type {
  BatchDownloadJob,
  BatchDownloadJobStatus,
  BatchDownloadJobType,
} from '@event-platform/shared';
import { apiFetch } from '../../lib/api';

export type BatchAssetType = BatchDownloadJobType;

export interface BatchProgress {
  done: number;
  total: number;
  status: BatchDownloadJobStatus;
  current?: string;
}

export async function createBatchDownloadJob(
  eventId: string,
  type: BatchAssetType,
  signal?: AbortSignal,
): Promise<BatchDownloadJob> {
  const response = await apiFetch<{ job: BatchDownloadJob }>(`/events/${eventId}/batch-downloads`, {
    method: 'POST',
    body: JSON.stringify({ type }),
    signal,
  });

  return response.data.job;
}

export async function fetchBatchDownloadJob(
  eventId: string,
  jobId: string,
  signal?: AbortSignal,
): Promise<BatchDownloadJob> {
  const response = await apiFetch<{ job: BatchDownloadJob }>(
    `/events/${eventId}/batch-downloads/${jobId}`,
    { signal },
  );

  return response.data.job;
}

export async function cancelBatchDownloadJob(
  eventId: string,
  jobId: string,
): Promise<BatchDownloadJob> {
  const response = await apiFetch<{ job: BatchDownloadJob }>(
    `/events/${eventId}/batch-downloads/${jobId}/cancel`,
    { method: 'POST' },
  );

  return response.data.job;
}

export function batchDownloadFileUrl(eventId: string, jobId: string): string {
  return `/api/v1/events/${eventId}/batch-downloads/${jobId}/download`;
}
