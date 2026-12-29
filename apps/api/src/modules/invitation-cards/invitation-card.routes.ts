import { PERMISSION_KEYS, updateInvitationCardSettingsSchema } from '@event-platform/shared';
import { Router } from 'express';
import multer from 'multer';
import { AppError } from '../../lib/app-error';
import { getRouteParam } from '../../lib/params';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireApproved } from '../../middlewares/auth';
import { requireEventAccess, requireEventWritable } from '../../middlewares/event';
import {
  deleteInvitationCardTemplate,
  getInvitationCardData,
  getInvitationCardSettings,
  listInvitationCardBatch,
  listInvitationCardRecipients,
  updateInvitationCardSettings,
  uploadInvitationCardTemplate,
} from './invitation-card.service';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype)) {
      callback(
        new AppError(422, 'INVALID_FILE_TYPE', 'Template harus berupa gambar PNG, JPG, atau WebP.'),
      );
      return;
    }

    callback(null, true);
  },
});

export const invitationCardRouter = Router({ mergeParams: true });

invitationCardRouter.use(requireAuth, requireApproved);

invitationCardRouter.get(
  '/',
  requireEventAccess(PERMISSION_KEYS.INVITATION_CARD_MANAGE),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        items: await listInvitationCardRecipients(req.eventAccess!),
      },
    });
  }),
);

invitationCardRouter.get(
  '/settings',
  requireEventAccess(PERMISSION_KEYS.INVITATION_CARD_MANAGE),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        settings: await getInvitationCardSettings(req.eventAccess!.event.id),
      },
    });
  }),
);

invitationCardRouter.patch(
  '/settings',
  requireEventAccess(PERMISSION_KEYS.INVITATION_CARD_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const input = updateInvitationCardSettingsSchema.parse(req.body);
    const settings = await updateInvitationCardSettings(req.user!, req.eventAccess!, input, req);

    res.json({ success: true, data: { settings } });
  }),
);

invitationCardRouter.post(
  '/template',
  requireEventAccess(PERMISSION_KEYS.INVITATION_CARD_MANAGE),
  requireEventWritable,
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError(422, 'FILE_REQUIRED', 'Pilih file template kartu undangan.');
    }

    const orientation =
      req.body.orientation === 'landscape'
        ? 'landscape'
        : req.body.orientation === 'portrait'
          ? 'portrait'
          : undefined;
    const settings = await uploadInvitationCardTemplate(
      req.user!,
      req.eventAccess!,
      req.file,
      orientation,
      req,
    );

    res.json({ success: true, data: { settings } });
  }),
);

invitationCardRouter.delete(
  '/template',
  requireEventAccess(PERMISSION_KEYS.INVITATION_CARD_MANAGE),
  requireEventWritable,
  asyncHandler(async (req, res) => {
    const settings = await deleteInvitationCardTemplate(req.user!, req.eventAccess!, req);

    res.json({ success: true, data: { settings } });
  }),
);

invitationCardRouter.get(
  '/batch',
  requireEventAccess(PERMISSION_KEYS.INVITATION_CARD_MANAGE),
  asyncHandler(async (req, res) => {
    const items = await listInvitationCardBatch(req.eventAccess!);

    res.json({ success: true, data: { items } });
  }),
);

invitationCardRouter.get(
  '/:registrationId',
  requireEventAccess(PERMISSION_KEYS.INVITATION_CARD_MANAGE),
  asyncHandler(async (req, res) => {
    const card = await getInvitationCardData(
      req.eventAccess!,
      getRouteParam(req, 'registrationId'),
    );

    res.json({ success: true, data: { card } });
  }),
);
