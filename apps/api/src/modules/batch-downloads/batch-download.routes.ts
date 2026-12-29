import {
  createBatchDownloadJobSchema,
  PERMISSION_KEYS,
  type BatchDownloadJobType,
  type PermissionKey,
} from '@event-platform/shared';
import { Router, type Request } from 'express';
import { ForbiddenError, NotFoundError } from '../../lib/app-error';
import { getRouteParam } from '../../lib/params';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireApproved } from '../../middlewares/auth';
import { requireEventAccess } from '../../middlewares/event';
import type { EventAccess } from '../events/event.service';
import {
  cancelBatchDownloadJob,
  createBatchDownloadJob,
  getBatchDownloadFile,
  getBatchDownloadJob,
} from './batch-download.service';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getJobId(req: Request): string {
  const jobId = getRouteParam(req, 'jobId');

  if (!UUID_PATTERN.test(jobId)) {
    throw new NotFoundError('Job unduhan tidak ditemukan.');
  }

  return jobId;
}

function requiredPermission(type: BatchDownloadJobType): PermissionKey {
  return type === 'invitation-card'
    ? PERMISSION_KEYS.INVITATION_CARD_MANAGE
    : PERMISSION_KEYS.REGISTRATION_MANAGE;
}

function assertJobPermission(access: EventAccess, type: BatchDownloadJobType): void {
  if (!access.permissions.includes(requiredPermission(type))) {
    throw new ForbiddenError('Anda tidak memiliki izin untuk aksi event ini.');
  }
}

export const batchDownloadRouter = Router({ mergeParams: true });

batchDownloadRouter.use(requireAuth, requireApproved);

batchDownloadRouter.post(
  '/',
  requireEventAccess(),
  asyncHandler(async (req, res) => {
    const input = createBatchDownloadJobSchema.parse(req.body);
    assertJobPermission(req.eventAccess!, input.type);
    const job = await createBatchDownloadJob(req.eventAccess!, req.user!.id, input.type);

    res.status(202).json({ success: true, data: { job } });
  }),
);

batchDownloadRouter.get(
  '/:jobId',
  requireEventAccess(),
  asyncHandler(async (req, res) => {
    const job = await getBatchDownloadJob(req.eventAccess!, getJobId(req));
    assertJobPermission(req.eventAccess!, job.type);

    res.json({ success: true, data: { job } });
  }),
);

batchDownloadRouter.post(
  '/:jobId/cancel',
  requireEventAccess(),
  asyncHandler(async (req, res) => {
    const jobId = getJobId(req);
    const job = await getBatchDownloadJob(req.eventAccess!, jobId);
    assertJobPermission(req.eventAccess!, job.type);
    const cancelled = await cancelBatchDownloadJob(req.eventAccess!, jobId);

    res.json({ success: true, data: { job: cancelled } });
  }),
);

batchDownloadRouter.get(
  '/:jobId/download',
  requireEventAccess(),
  asyncHandler(async (req, res) => {
    const job = await getBatchDownloadJob(req.eventAccess!, getJobId(req));
    assertJobPermission(req.eventAccess!, job.type);
    const file = await getBatchDownloadFile(job);

    await new Promise<void>((resolve, reject) => {
      res.download(
        file.filePath,
        file.filename,
        {
          headers: {
            'Content-Type': 'application/zip',
            'Cache-Control': 'private, no-store',
          },
        },
        (error) => {
          if (error) {
            if (!res.headersSent) {
              reject(error);
            } else {
              resolve();
            }
            return;
          }

          resolve();
        },
      );
    });
  }),
);
