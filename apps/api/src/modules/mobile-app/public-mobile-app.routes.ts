import { Router } from 'express';
import { asyncHandler } from '../../middlewares/async-handler';
import { getPublicMobileAppUpdateConfig } from './mobile-app.service';

export const publicMobileAppRouter = Router();

publicMobileAppRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json({
      success: true,
      data: await getPublicMobileAppUpdateConfig(),
    });
  }),
);
