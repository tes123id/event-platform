import { eventAnnouncementRequestSchema, PERMISSION_KEYS } from '@event-platform/shared';
import { Router } from 'express';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireApproved } from '../../middlewares/auth';
import { requireEventAccess } from '../../middlewares/event';
import { announcementLimiter } from '../../middlewares/rate-limit';
import { listEventAnnouncements, sendEventAnnouncement } from './announcement.service';

export const announcementRouter = Router({ mergeParams: true });

announcementRouter.use(requireAuth, requireApproved);

announcementRouter.get(
  '/',
  requireEventAccess(PERMISSION_KEYS.ANNOUNCEMENT_MANAGE),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        items: await listEventAnnouncements(req.eventAccess!),
      },
    });
  }),
);

announcementRouter.post(
  '/',
  requireEventAccess(PERMISSION_KEYS.ANNOUNCEMENT_MANAGE),
  announcementLimiter,
  asyncHandler(async (req, res) => {
    const input = eventAnnouncementRequestSchema.parse(req.body);
    const announcement = await sendEventAnnouncement(req.user!, req.eventAccess!, input, req);

    res.status(201).json({
      success: true,
      data: { announcement },
    });
  }),
);
