import {
  attendanceManualRequestSchema,
  attendancePreviewRequestSchema,
  attendanceVerifyRequestSchema,
  PERMISSION_KEYS,
} from '@event-platform/shared';
import { Router } from 'express';
import { ForbiddenError, NotFoundError } from '../../lib/app-error';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireApproved } from '../../middlewares/auth';
import { getEventAccess } from '../events/event.service';
import {
  getOperatorContext,
  getSessionEventId,
  manualCheckin,
  previewQrAttendance,
  verifyQrAttendance,
} from './attendance.service';

export const attendanceRouter = Router();

attendanceRouter.use(requireAuth, requireApproved);

attendanceRouter.get(
  '/context',
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: await getOperatorContext(req.user!.id),
    });
  }),
);

attendanceRouter.post(
  '/preview',
  asyncHandler(async (req, res) => {
    const input = attendancePreviewRequestSchema.parse(req.body);
    const eventId = await getSessionEventId(input.sessionId);
    const access = await getEventAccess(req.user!.id, eventId);

    if (!access) {
      throw new NotFoundError('Sesi tidak ditemukan.');
    }
    if (!access.permissions.includes(PERMISSION_KEYS.ATTENDANCE_SCAN)) {
      throw new ForbiddenError('Anda tidak memiliki izin scan attendance.');
    }

    const result = await previewQrAttendance(access, input);

    res.json({
      success: true,
      data: result,
    });
  }),
);

attendanceRouter.post(
  '/verify',
  asyncHandler(async (req, res) => {
    const input = attendanceVerifyRequestSchema.parse(req.body);
    const eventId = await getSessionEventId(input.sessionId);
    const access = await getEventAccess(req.user!.id, eventId);

    if (!access) {
      throw new NotFoundError('Sesi tidak ditemukan.');
    }
    if (!access.permissions.includes(PERMISSION_KEYS.ATTENDANCE_SCAN)) {
      throw new ForbiddenError('Anda tidak memiliki izin scan attendance.');
    }

    const result = await verifyQrAttendance(req.user!, access, input, req);

    res.json({
      success: true,
      data: result,
    });
  }),
);

attendanceRouter.post(
  '/manual',
  asyncHandler(async (req, res) => {
    const input = attendanceManualRequestSchema.parse(req.body);
    const eventId = await getSessionEventId(input.sessionId);
    const access = await getEventAccess(req.user!.id, eventId);

    if (!access) {
      throw new NotFoundError('Sesi tidak ditemukan.');
    }
    if (!access.permissions.includes(PERMISSION_KEYS.ATTENDANCE_MANUAL)) {
      throw new ForbiddenError('Anda tidak memiliki izin verifikasi manual.');
    }

    const result = await manualCheckin(req.user!, access, input, req);

    res.json({
      success: true,
      data: result,
    });
  }),
);
