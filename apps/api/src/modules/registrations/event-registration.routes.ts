import {
  bulkApproveRegistrationsRequestSchema,
  bulkRejectRegistrationsRequestSchema,
  commitParticipantImportRequestSchema,
  manualParticipantRequestSchema,
  MAX_IMPORT_BYTES,
  PERMISSION_KEYS,
  REGISTRATION_STATUSES,
  registrationReasonSchema,
  updateParticipantRequestSchema,
} from '@event-platform/shared';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { AppError } from '../../lib/app-error';
import { getRouteParam } from '../../lib/params';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireEventAccess, requireEventWritable } from '../../middlewares/event';
import {
  getImportDetail,
  createParticipantImport,
  commitParticipantImport,
  buildImportTemplate,
} from './import.service';
import {
  approveRegistration,
  bulkApproveRegistrations,
  bulkRejectRegistrations,
  cancelRegistration,
  createManualRegistration,
  getRegistrationDetail,
  listParticipantQrBatch,
  listParticipantsForEvent,
  rejectRegistration,
  reissueRegistrationQr,
  updateRegistrationParticipant,
  registrationQrImage,
} from './registration.service';

export const eventRegistrationRouter = Router({ mergeParams: true });

const listQuerySchema = z.object({
  status: z.enum(REGISTRATION_STATUSES).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMPORT_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, callback) => {
    const filename = file.originalname.toLowerCase();
    const allowed =
      filename.endsWith('.csv') ||
      filename.endsWith('.xlsx') ||
      file.mimetype === 'text/csv' ||
      file.mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    if (!allowed) {
      callback(new AppError(422, 'UNSUPPORTED_FILE', 'File harus berformat CSV atau XLSX.'));
      return;
    }

    callback(null, true);
  },
});

eventRegistrationRouter.get(
  '/participants',
  requireEventAccess(PERMISSION_KEYS.PARTICIPANT_MANAGE),
  asyncHandler(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const result = await listParticipantsForEvent(req.eventAccess!.event.id, query);

    res.json({
      success: true,
      data: { items: result.items },
      meta: result.meta,
    });
  }),
);

eventRegistrationRouter.get(
  '/participants/qr-batch',
  requireEventAccess(PERMISSION_KEYS.REGISTRATION_MANAGE),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        items: await listParticipantQrBatch(req.eventAccess!.event.id),
      },
    });
  }),
);

eventRegistrationRouter.post(
  '/participants',
  requireEventAccess(PERMISSION_KEYS.PARTICIPANT_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const input = manualParticipantRequestSchema.parse(req.body);
    const registration = await createManualRegistration(req.user!, req.eventAccess!, input, req);

    res.status(201).json({
      success: true,
      data: { registration },
    });
  }),
);

eventRegistrationRouter.patch(
  '/participants/:registrationId',
  requireEventAccess(PERMISSION_KEYS.PARTICIPANT_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const input = updateParticipantRequestSchema.parse(req.body);
    const registration = await updateRegistrationParticipant(
      req.user!,
      req.eventAccess!,
      getRouteParam(req, 'registrationId'),
      input,
      req,
    );

    res.json({
      success: true,
      data: { registration },
    });
  }),
);

eventRegistrationRouter.post(
  '/participants/import',
  requireEventAccess(PERMISSION_KEYS.PARTICIPANT_MANAGE),
  requireEventWritable,
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError(422, 'FILE_REQUIRED', 'File import wajib diunggah.');
    }

    const detail = await createParticipantImport(req.user!, req.eventAccess!, req.file, req);

    res.status(201).json({
      success: true,
      data: { import: detail },
    });
  }),
);

eventRegistrationRouter.get(
  '/participants/import/template',
  requireEventAccess(PERMISSION_KEYS.PARTICIPANT_MANAGE),
  asyncHandler(async (req, res) => {
    const format = req.query.format === 'csv' ? 'csv' : 'xlsx';
    const template = await buildImportTemplate(req.eventAccess!, format);

    res.setHeader('Content-Type', template.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${template.filename}"`);
    res.send(template.buffer);
  }),
);

eventRegistrationRouter.get(
  '/participants/import/:importId',
  requireEventAccess(PERMISSION_KEYS.PARTICIPANT_MANAGE),
  asyncHandler(async (req, res) => {
    const detail = await getImportDetail(req.eventAccess!.event.id, getRouteParam(req, 'importId'));

    res.json({
      success: true,
      data: { import: detail },
    });
  }),
);

eventRegistrationRouter.post(
  '/participants/import/:importId/commit',
  requireEventAccess(PERMISSION_KEYS.PARTICIPANT_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const input = commitParticipantImportRequestSchema.parse(req.body ?? {});
    const detail = await commitParticipantImport(
      req.user!,
      req.eventAccess!,
      getRouteParam(req, 'importId'),
      input,
      req,
    );

    res.json({
      success: true,
      data: { import: detail },
    });
  }),
);

eventRegistrationRouter.get(
  '/registrations',
  requireEventAccess(PERMISSION_KEYS.REGISTRATION_MANAGE),
  asyncHandler(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const result = await listParticipantsForEvent(req.eventAccess!.event.id, query);

    res.json({
      success: true,
      data: { items: result.items },
      meta: result.meta,
    });
  }),
);

eventRegistrationRouter.post(
  '/registrations/bulk-approve',
  requireEventAccess(PERMISSION_KEYS.REGISTRATION_APPROVE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const { registrationIds } = bulkApproveRegistrationsRequestSchema.parse(req.body);
    const result = await bulkApproveRegistrations(
      req.user!,
      req.eventAccess!,
      registrationIds,
      req,
    );

    res.json({
      success: true,
      data: { result },
    });
  }),
);

eventRegistrationRouter.post(
  '/registrations/bulk-reject',
  requireEventAccess(PERMISSION_KEYS.REGISTRATION_APPROVE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const { registrationIds, reason } = bulkRejectRegistrationsRequestSchema.parse(req.body);
    const result = await bulkRejectRegistrations(
      req.user!,
      req.eventAccess!,
      registrationIds,
      reason,
      req,
    );

    res.json({
      success: true,
      data: { result },
    });
  }),
);

eventRegistrationRouter.get(
  '/registrations/:registrationId',
  requireEventAccess(PERMISSION_KEYS.REGISTRATION_MANAGE),
  asyncHandler(async (req, res) => {
    const registration = await getRegistrationDetail(
      req.eventAccess!.event.id,
      getRouteParam(req, 'registrationId'),
    );

    res.json({
      success: true,
      data: { registration },
    });
  }),
);

eventRegistrationRouter.post(
  '/registrations/:registrationId/approve',
  requireEventAccess(PERMISSION_KEYS.REGISTRATION_APPROVE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const registration = await approveRegistration(
      req.user!,
      req.eventAccess!,
      getRouteParam(req, 'registrationId'),
      req,
    );

    res.json({
      success: true,
      data: { registration },
    });
  }),
);

eventRegistrationRouter.post(
  '/registrations/:registrationId/reject',
  requireEventAccess(PERMISSION_KEYS.REGISTRATION_APPROVE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const { reason } = registrationReasonSchema.parse(req.body);
    const registration = await rejectRegistration(
      req.user!,
      req.eventAccess!,
      getRouteParam(req, 'registrationId'),
      reason,
      req,
    );

    res.json({
      success: true,
      data: { registration },
    });
  }),
);

eventRegistrationRouter.post(
  '/registrations/:registrationId/cancel',
  requireEventAccess(PERMISSION_KEYS.REGISTRATION_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const { reason } = registrationReasonSchema.parse(req.body);
    const registration = await cancelRegistration(
      req.user!,
      req.eventAccess!,
      getRouteParam(req, 'registrationId'),
      reason,
      req,
    );

    res.json({
      success: true,
      data: { registration },
    });
  }),
);

eventRegistrationRouter.post(
  '/registrations/:registrationId/qr/reissue',
  requireEventAccess(PERMISSION_KEYS.QR_REISSUE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const qr = await reissueRegistrationQr(
      req.user!,
      req.eventAccess!,
      getRouteParam(req, 'registrationId'),
      req,
    );

    res.json({
      success: true,
      data: { qr },
    });
  }),
);

eventRegistrationRouter.get(
  '/registrations/:registrationId/qr',
  requireEventAccess(PERMISSION_KEYS.REGISTRATION_MANAGE),
  asyncHandler(async (req, res) => {
    const qr = await registrationQrImage(
      req.eventAccess!.event.id,
      getRouteParam(req, 'registrationId'),
    );

    res.json({
      success: true,
      data: { qr },
    });
  }),
);
