import { Router } from 'express';
import { getRouteParam } from '../../lib/params';
import { asyncHandler } from '../../middlewares/async-handler';
import { getPublicCertificate } from './certificate.service';

export const publicCertificateRouter = Router();

publicCertificateRouter.get(
  '/:code',
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        certificate: await getPublicCertificate(getRouteParam(req, 'code')),
      },
    });
  }),
);
