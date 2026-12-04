import { Router } from 'express';
import { getRouteParam } from '../../lib/params';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireApproved } from '../../middlewares/auth';
import { acceptOrganizationInvitation } from './organization.service';

export const invitationRouter = Router();

invitationRouter.post(
  '/:token/accept',
  requireAuth,
  requireApproved,
  asyncHandler(async (req, res) => {
    const organization = await acceptOrganizationInvitation(
      req.user!,
      getRouteParam(req, 'token'),
      req,
    );

    res.json({
      success: true,
      data: { organization },
    });
  }),
);
