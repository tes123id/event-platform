import { PERMISSION_KEYS, updateTicketCardSettingsSchema } from '@event-platform/shared';
import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { AppError } from '../../lib/app-error';
import { getRouteParam } from '../../lib/params';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireApproved } from '../../middlewares/auth';
import { requireEventAccess, requireEventWritable } from '../../middlewares/event';
import {
  deleteTicketCardImage,
  getTicketCardData,
  listTicketCardBatch,
  updateTicketCardSettings,
  uploadTicketCardImage,
  type TicketCardImageKind,
} from './ticket-card.service';
import { getTicketCardSettings } from './ticket-card-settings';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype)) {
      callback(new AppError(422, 'INVALID_FILE_TYPE', 'Gambar harus berupa PNG, JPG, atau WebP.'));
      return;
    }

    callback(null, true);
  },
});

export const ticketCardRouter = Router({ mergeParams: true });

ticketCardRouter.use(requireAuth, requireApproved);

ticketCardRouter.get(
  '/settings',
  requireEventAccess(PERMISSION_KEYS.REGISTRATION_MANAGE),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        settings: await getTicketCardSettings(req.eventAccess!.event.id),
      },
    });
  }),
);

ticketCardRouter.patch(
  '/settings',
  requireEventAccess(PERMISSION_KEYS.REGISTRATION_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const input = updateTicketCardSettingsSchema.parse(req.body);
    const settings = await updateTicketCardSettings(req.user!, req.eventAccess!, input, req);

    res.json({ success: true, data: { settings } });
  }),
);

function uploadHandler(kind: TicketCardImageKind): RequestHandler {
  return asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError(422, 'FILE_REQUIRED', 'Pilih file gambar yang akan diunggah.');
    }

    const settings = await uploadTicketCardImage(req.user!, req.eventAccess!, kind, req.file, req);

    res.json({ success: true, data: { settings } });
  });
}

ticketCardRouter.post(
  '/background',
  requireEventAccess(PERMISSION_KEYS.REGISTRATION_MANAGE),
  requireEventWritable,
  upload.single('file'),
  uploadHandler('background'),
);

ticketCardRouter.delete(
  '/background',
  requireEventAccess(PERMISSION_KEYS.REGISTRATION_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const settings = await deleteTicketCardImage(req.user!, req.eventAccess!, 'background', req);

    res.json({ success: true, data: { settings } });
  }),
);

ticketCardRouter.post(
  '/header',
  requireEventAccess(PERMISSION_KEYS.REGISTRATION_MANAGE),
  requireEventWritable,
  upload.single('file'),
  uploadHandler('header'),
);

ticketCardRouter.delete(
  '/header',
  requireEventAccess(PERMISSION_KEYS.REGISTRATION_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const settings = await deleteTicketCardImage(req.user!, req.eventAccess!, 'header', req);

    res.json({ success: true, data: { settings } });
  }),
);

ticketCardRouter.get(
  '/batch',
  requireEventAccess(PERMISSION_KEYS.REGISTRATION_MANAGE),
  asyncHandler(async (req, res) => {
    const items = await listTicketCardBatch(req.eventAccess!);

    res.json({ success: true, data: { items } });
  }),
);

ticketCardRouter.get(
  '/:registrationId',
  requireEventAccess(PERMISSION_KEYS.REGISTRATION_MANAGE),
  asyncHandler(async (req, res) => {
    const card = await getTicketCardData(req.eventAccess!, getRouteParam(req, 'registrationId'));

    res.json({ success: true, data: { card } });
  }),
);
