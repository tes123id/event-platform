import {
  eventCertificateSettingsSchema,
  issueCertificatesRequestSchema,
  PERMISSION_KEYS,
  registrationReasonSchema,
} from '@event-platform/shared';
import { Router } from 'express';
import { getRouteParam } from '../../lib/params';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireApproved } from '../../middlewares/auth';
import { requireEventAccess } from '../../middlewares/event';
import {
  getCertificateDashboard,
  issueCertificates,
  revokeCertificate,
  updateCertificateSettings,
} from './certificate.service';

export const certificateRouter = Router({ mergeParams: true });

certificateRouter.use(requireAuth, requireApproved);

certificateRouter.get(
  '/',
  requireEventAccess(PERMISSION_KEYS.CERTIFICATE_MANAGE),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        dashboard: await getCertificateDashboard(req.eventAccess!),
      },
    });
  }),
);

certificateRouter.patch(
  '/settings',
  requireEventAccess(PERMISSION_KEYS.CERTIFICATE_MANAGE),
  asyncHandler(async (req, res) => {
    const input = eventCertificateSettingsSchema.parse(req.body);
    const settings = await updateCertificateSettings(req.user!.id, req.eventAccess!, input, req);

    res.json({
      success: true,
      data: { settings },
    });
  }),
);

certificateRouter.post(
  '/issue',
  requireEventAccess(PERMISSION_KEYS.CERTIFICATE_MANAGE),
  asyncHandler(async (req, res) => {
    const { registrationIds } = issueCertificatesRequestSchema.parse(req.body);
    const result = await issueCertificates(req.user!.id, req.eventAccess!, registrationIds, req);

    res.json({
      success: true,
      data: { result },
    });
  }),
);

certificateRouter.post(
  '/:certificateId/revoke',
  requireEventAccess(PERMISSION_KEYS.CERTIFICATE_MANAGE),
  asyncHandler(async (req, res) => {
    const { reason } = registrationReasonSchema.parse(req.body);
    const certificate = await revokeCertificate(
      req.user!.id,
      req.eventAccess!,
      getRouteParam(req, 'certificateId'),
      reason,
      req,
    );

    res.json({
      success: true,
      data: { certificate },
    });
  }),
);
