import {
  assignStaffRequestSchema,
  attendanceRevokeRequestSchema,
  cancelEventRequestSchema,
  createCustomFieldRequestSchema,
  deletionReasonRequestSchema,
  createSessionRequestSchema,
  PERMISSION_KEYS,
  reorderSessionsRequestSchema,
  updateCustomFieldRequestSchema,
  updateEventRequestSchema,
  updateSessionRequestSchema,
  updateStaffRequestSchema,
} from '@event-platform/shared';
import { Router } from 'express';
import { AppError } from '../../lib/app-error';
import { imageUploadMiddleware } from '../../lib/image-upload';
import { getRouteParam } from '../../lib/params';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireApproved } from '../../middlewares/auth';
import { requireEventAccess, requireEventWritable } from '../../middlewares/event';
import {
  archiveEvent,
  cancelEvent,
  deleteEvent,
  getEventDetailForUser,
  unarchiveEvent,
  publishEvent,
  unpublishEvent,
  updateEvent,
} from './event.service';
import { deleteEventPoster, uploadEventPoster } from './event-poster.service';
import { duplicateEvent } from './duplicate.service';
import {
  archiveEventSession,
  createEventSession,
  deleteEventSession,
  unarchiveEventSession,
  listEventSessions,
  reorderEventSessions,
  updateEventSession,
} from './session.service';
import {
  assignEventStaff,
  listEventStaff,
  listStaffCandidates,
  removeEventStaff,
  updateEventStaff,
} from './staff.service';
import {
  archiveEventCustomField,
  createEventCustomField,
  listEventCustomFields,
  updateEventCustomField,
} from './custom-field.service';
import {
  listSessionAttendances,
  revokeAttendance,
  searchAttendanceParticipants,
} from '../attendance/attendance.service';

export const eventRouter = Router();

eventRouter.use(requireAuth, requireApproved);

eventRouter.get(
  '/:eventId',
  requireEventAccess(),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        event: await getEventDetailForUser(req.user!.id, req.eventAccess!.event.id),
      },
    });
  }),
);

eventRouter.post(
  '/:eventId/duplicate',
  requireEventAccess(PERMISSION_KEYS.EVENT_CREATE),
  asyncHandler(async (req, res) => {
    const event = await duplicateEvent(req.user!, req.eventAccess!, req);

    res.status(201).json({
      success: true,
      data: { event },
    });
  }),
);

eventRouter.patch(
  '/:eventId',
  requireEventAccess(PERMISSION_KEYS.EVENT_UPDATE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const input = updateEventRequestSchema.parse(req.body);
    const event = await updateEvent(req.user!, req.eventAccess!, input, req);

    res.json({
      success: true,
      data: { event },
    });
  }),
);

eventRouter.post(
  '/:eventId/poster',
  requireEventAccess(PERMISSION_KEYS.EVENT_UPDATE),
  requireEventWritable,
  imageUploadMiddleware('Poster harus berupa gambar PNG, JPG, atau WebP.').single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError(422, 'FILE_REQUIRED', 'Pilih file poster event.');
    }

    const event = await uploadEventPoster(req.user!, req.eventAccess!, req.file, req);

    res.json({ success: true, data: { event } });
  }),
);

eventRouter.delete(
  '/:eventId/poster',
  requireEventAccess(PERMISSION_KEYS.EVENT_UPDATE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const event = await deleteEventPoster(req.user!, req.eventAccess!, req);

    res.json({ success: true, data: { event } });
  }),
);

eventRouter.post(
  '/:eventId/publish',
  requireEventAccess(PERMISSION_KEYS.EVENT_PUBLISH),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        event: await publishEvent(req.user!, req.eventAccess!, req),
      },
    });
  }),
);

eventRouter.post(
  '/:eventId/unpublish',
  requireEventAccess(PERMISSION_KEYS.EVENT_PUBLISH),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        event: await unpublishEvent(req.user!, req.eventAccess!, req),
      },
    });
  }),
);

eventRouter.post(
  '/:eventId/cancel',
  requireEventAccess(PERMISSION_KEYS.EVENT_PUBLISH),
  asyncHandler(async (req, res) => {
    const input = cancelEventRequestSchema.parse(req.body);
    res.json({
      success: true,
      data: {
        event: await cancelEvent(req.user!, req.eventAccess!, input, req),
      },
    });
  }),
);

eventRouter.post(
  '/:eventId/archive',
  requireEventAccess(PERMISSION_KEYS.EVENT_ARCHIVE),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        event: await archiveEvent(req.user!, req.eventAccess!, req),
      },
    });
  }),
);

eventRouter.post(
  '/:eventId/unarchive',
  requireEventAccess(PERMISSION_KEYS.EVENT_ARCHIVE),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        event: await unarchiveEvent(req.user!, req.eventAccess!, req),
      },
    });
  }),
);

eventRouter.delete(
  '/:eventId',
  requireEventAccess(PERMISSION_KEYS.EVENT_DELETE),
  asyncHandler(async (req, res) => {
    const input = deletionReasonRequestSchema.parse(req.body);
    await deleteEvent(req.user!, req.eventAccess!, input.reason, req);

    res.json({
      success: true,
      data: { deleted: true },
    });
  }),
);

eventRouter.get(
  '/:eventId/sessions',
  requireEventAccess(),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        items: await listEventSessions(req.eventAccess!.event.id),
      },
    });
  }),
);

eventRouter.post(
  '/:eventId/sessions',
  requireEventAccess(PERMISSION_KEYS.SESSION_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const input = createSessionRequestSchema.parse(req.body);
    const session = await createEventSession(req.user!, req.eventAccess!, input, req);

    res.status(201).json({
      success: true,
      data: { session },
    });
  }),
);

eventRouter.patch(
  '/:eventId/sessions/:sessionId',
  requireEventAccess(PERMISSION_KEYS.SESSION_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const input = updateSessionRequestSchema.parse(req.body);
    const session = await updateEventSession(
      req.user!,
      req.eventAccess!,
      getRouteParam(req, 'sessionId'),
      input,
      req,
    );

    res.json({
      success: true,
      data: { session },
    });
  }),
);

eventRouter.post(
  '/:eventId/sessions/reorder',
  requireEventAccess(PERMISSION_KEYS.SESSION_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const input = reorderSessionsRequestSchema.parse(req.body);
    const items = await reorderEventSessions(req.user!, req.eventAccess!, input, req);

    res.json({
      success: true,
      data: { items },
    });
  }),
);

eventRouter.post(
  '/:eventId/sessions/:sessionId/archive',
  requireEventAccess(PERMISSION_KEYS.SESSION_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const session = await archiveEventSession(
      req.user!,
      req.eventAccess!,
      getRouteParam(req, 'sessionId'),
      req,
    );

    res.json({
      success: true,
      data: { session },
    });
  }),
);

eventRouter.post(
  '/:eventId/sessions/:sessionId/unarchive',
  requireEventAccess(PERMISSION_KEYS.SESSION_MANAGE),
  asyncHandler(async (req, res) => {
    const session = await unarchiveEventSession(
      req.user!,
      req.eventAccess!,
      getRouteParam(req, 'sessionId'),
      req,
    );

    res.json({
      success: true,
      data: { session },
    });
  }),
);

eventRouter.delete(
  '/:eventId/sessions/:sessionId',
  requireEventAccess(PERMISSION_KEYS.SESSION_MANAGE),
  asyncHandler(async (req, res) => {
    const input = deletionReasonRequestSchema.parse(req.body);
    await deleteEventSession(
      req.user!,
      req.eventAccess!,
      getRouteParam(req, 'sessionId'),
      input.reason,
      req,
    );

    res.json({
      success: true,
      data: { deleted: true },
    });
  }),
);

eventRouter.get(
  '/:eventId/staff/candidates',
  requireEventAccess(PERMISSION_KEYS.STAFF_MANAGE),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        items: await listStaffCandidates(req.eventAccess!),
      },
    });
  }),
);

eventRouter.get(
  '/:eventId/staff',
  requireEventAccess(PERMISSION_KEYS.STAFF_MANAGE),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        items: await listEventStaff(req.eventAccess!.event.id),
      },
    });
  }),
);

eventRouter.post(
  '/:eventId/staff',
  requireEventAccess(PERMISSION_KEYS.STAFF_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const input = assignStaffRequestSchema.parse(req.body);
    const staff = await assignEventStaff(req.user!, req.eventAccess!, input, req);

    res.status(201).json({
      success: true,
      data: { staff },
    });
  }),
);

eventRouter.patch(
  '/:eventId/staff/:staffId',
  requireEventAccess(PERMISSION_KEYS.STAFF_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const input = updateStaffRequestSchema.parse(req.body);
    const staff = await updateEventStaff(
      req.user!,
      req.eventAccess!,
      getRouteParam(req, 'staffId'),
      input,
      req,
    );

    res.json({
      success: true,
      data: { staff },
    });
  }),
);

eventRouter.delete(
  '/:eventId/staff/:staffId',
  requireEventAccess(PERMISSION_KEYS.STAFF_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    await removeEventStaff(req.user!, req.eventAccess!, getRouteParam(req, 'staffId'), req);

    res.json({
      success: true,
      data: { removed: true },
    });
  }),
);

eventRouter.get(
  '/:eventId/sessions/:sessionId/attendances',
  requireEventAccess(PERMISSION_KEYS.ATTENDANCE_SCAN),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        items: await listSessionAttendances(req.eventAccess!, getRouteParam(req, 'sessionId')),
      },
    });
  }),
);

eventRouter.get(
  '/:eventId/attendance/search',
  requireEventAccess(PERMISSION_KEYS.ATTENDANCE_MANUAL),
  asyncHandler(async (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : undefined;

    res.json({
      success: true,
      data: {
        items: await searchAttendanceParticipants(req.eventAccess!.event.id, query, sessionId),
      },
    });
  }),
);

eventRouter.post(
  '/:eventId/attendances/:attendanceId/revoke',
  requireEventAccess(PERMISSION_KEYS.ATTENDANCE_CORRECT),
  asyncHandler(async (req, res) => {
    const input = attendanceRevokeRequestSchema.parse(req.body);
    await revokeAttendance(
      req.user!,
      req.eventAccess!,
      getRouteParam(req, 'attendanceId'),
      input.reason,
      req,
    );

    res.json({
      success: true,
      data: { revoked: true },
    });
  }),
);

eventRouter.get(
  '/:eventId/custom-fields',
  requireEventAccess(),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        items: await listEventCustomFields(req.eventAccess!.event.id),
      },
    });
  }),
);

eventRouter.post(
  '/:eventId/custom-fields',
  requireEventAccess(PERMISSION_KEYS.CUSTOM_FIELD_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const input = createCustomFieldRequestSchema.parse(req.body);
    const field = await createEventCustomField(req.user!, req.eventAccess!, input, req);

    res.status(201).json({
      success: true,
      data: { field },
    });
  }),
);

eventRouter.patch(
  '/:eventId/custom-fields/:fieldId',
  requireEventAccess(PERMISSION_KEYS.CUSTOM_FIELD_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const input = updateCustomFieldRequestSchema.parse(req.body);
    const field = await updateEventCustomField(
      req.user!,
      req.eventAccess!,
      getRouteParam(req, 'fieldId'),
      input,
      req,
    );

    res.json({
      success: true,
      data: { field },
    });
  }),
);

eventRouter.delete(
  '/:eventId/custom-fields/:fieldId',
  requireEventAccess(PERMISSION_KEYS.CUSTOM_FIELD_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const field = await archiveEventCustomField(
      req.user!,
      req.eventAccess!,
      getRouteParam(req, 'fieldId'),
      req,
    );

    res.json({
      success: true,
      data: { field },
    });
  }),
);
