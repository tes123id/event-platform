import { Router } from 'express';
import { z } from 'zod';
import { getRouteParam } from '../../lib/params';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireApproved } from '../../middlewares/auth';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './notification.service';

export const notificationRouter = Router();

notificationRouter.use(requireAuth, requireApproved);

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

notificationRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    res.json({
      success: true,
      data: await listNotifications(req.user!.id, query.limit),
    });
  }),
);

notificationRouter.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    const updated = await markAllNotificationsRead(req.user!.id);
    res.json({ success: true, data: { updated } });
  }),
);

notificationRouter.post(
  '/:notificationId/read',
  asyncHandler(async (req, res) => {
    const notification = await markNotificationRead(
      req.user!.id,
      getRouteParam(req, 'notificationId'),
    );
    res.json({ success: true, data: { notification } });
  }),
);
