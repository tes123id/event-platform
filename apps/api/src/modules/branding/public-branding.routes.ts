import { Router } from 'express';
import { asyncHandler } from '../../middlewares/async-handler';
import { getPlatformSettings } from '../admin/platform-settings.service';

export const publicBrandingRouter = Router();

publicBrandingRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const settings = await getPlatformSettings();

    res.set('Cache-Control', 'public, max-age=0, must-revalidate');
    res.json({
      success: true,
      data: {
        platformName: settings.platformName,
        logoLightUrl: settings.logoLightUrl,
        logoDarkUrl: settings.logoDarkUrl,
        faviconUrl: settings.faviconUrl,
      },
    });
  }),
);
