import {
  createOrganizationRequestSchema,
  inviteMemberRequestSchema,
  PERMISSION_KEYS,
  reportRangeQuerySchema,
  transferOwnerRequestSchema,
  updateMemberRoleRequestSchema,
  updateOrganizationRequestSchema,
} from '@event-platform/shared';
import { Router } from 'express';
import { getRouteParam } from '../../lib/params';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireApproved } from '../../middlewares/auth';
import { AppError } from '../../lib/app-error';
import {
  requireOrganizationAccess,
  requireOrganizationOwner,
  requireOrganizationWritable,
} from '../../middlewares/organization';
import {
  createOrganization,
  getOrganizationDetail,
  inviteOrganizationMember,
  listOrganizationInvitations,
  listOrganizationMembers,
  listUserOrganizations,
  removeOrganizationMember,
  revokeOrganizationInvitation,
  transferOrganizationOwner,
  updateOrganization,
  updateOrganizationMemberRole,
} from './organization.service';
import { getOrganizationDashboard } from '../reports/report.service';

export const organizationRouter = Router();

organizationRouter.use(requireAuth, requireApproved);

organizationRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        items: await listUserOrganizations(req.user!.id),
      },
    });
  }),
);

organizationRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    if (!req.user!.isSuperAdmin && !req.user!.canCreateOrganization) {
      throw new AppError(
        403,
        'ORGANIZATION_CREATE_FORBIDDEN',
        'Akun Anda belum memiliki izin untuk membuat organisasi. Hubungi admin platform.',
      );
    }

    const input = createOrganizationRequestSchema.parse(req.body);
    const organization = await createOrganization(req.user!, input, req);

    res.status(201).json({
      success: true,
      data: { organization },
    });
  }),
);

organizationRouter.get(
  '/:orgId',
  requireOrganizationAccess(PERMISSION_KEYS.ORGANIZATION_VIEW),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        organization: await getOrganizationDetail(
          req.user!.id,
          req.organizationAccess!.organization.id,
        ),
      },
    });
  }),
);

organizationRouter.get(
  '/:orgId/reports/dashboard',
  requireOrganizationAccess(PERMISSION_KEYS.REPORT_VIEW),
  asyncHandler(async (req, res) => {
    const query = reportRangeQuerySchema.parse(req.query);
    res.json({
      success: true,
      data: await getOrganizationDashboard(req.organizationAccess!, query, req.user!.id),
    });
  }),
);

organizationRouter.patch(
  '/:orgId',
  requireOrganizationAccess(PERMISSION_KEYS.ORGANIZATION_MANAGE),
  requireOrganizationWritable,
  asyncHandler(async (req, res) => {
    const input = updateOrganizationRequestSchema.parse(req.body);
    const organization = await updateOrganization(req.user!, req.organizationAccess!, input, req);

    res.json({
      success: true,
      data: { organization },
    });
  }),
);

organizationRouter.get(
  '/:orgId/members',
  requireOrganizationAccess(PERMISSION_KEYS.MEMBER_MANAGE),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        items: await listOrganizationMembers(req.organizationAccess!.organization.id),
      },
    });
  }),
);

organizationRouter.patch(
  '/:orgId/members/:memberId',
  requireOrganizationAccess(PERMISSION_KEYS.MEMBER_MANAGE),
  requireOrganizationWritable,
  asyncHandler(async (req, res) => {
    const input = updateMemberRoleRequestSchema.parse(req.body);
    const member = await updateOrganizationMemberRole(
      req.user!,
      req.organizationAccess!,
      getRouteParam(req, 'memberId'),
      input,
      req,
    );

    res.json({
      success: true,
      data: { member },
    });
  }),
);

organizationRouter.delete(
  '/:orgId/members/:memberId',
  requireOrganizationAccess(PERMISSION_KEYS.MEMBER_MANAGE),
  requireOrganizationWritable,
  asyncHandler(async (req, res) => {
    await removeOrganizationMember(
      req.user!,
      req.organizationAccess!,
      getRouteParam(req, 'memberId'),
      req,
    );

    res.json({
      success: true,
      data: { removed: true },
    });
  }),
);

organizationRouter.post(
  '/:orgId/transfer-owner',
  requireOrganizationAccess(PERMISSION_KEYS.MEMBER_MANAGE),
  requireOrganizationOwner,
  requireOrganizationWritable,
  asyncHandler(async (req, res) => {
    const input = transferOwnerRequestSchema.parse(req.body);
    const organization = await transferOrganizationOwner(
      req.user!,
      req.organizationAccess!,
      input,
      req,
    );

    res.json({
      success: true,
      data: { organization },
    });
  }),
);

organizationRouter.get(
  '/:orgId/invitations',
  requireOrganizationAccess(PERMISSION_KEYS.MEMBER_MANAGE),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        items: await listOrganizationInvitations(req.organizationAccess!.organization.id),
      },
    });
  }),
);

organizationRouter.post(
  '/:orgId/invitations',
  requireOrganizationAccess(PERMISSION_KEYS.MEMBER_MANAGE),
  requireOrganizationWritable,
  asyncHandler(async (req, res) => {
    const input = inviteMemberRequestSchema.parse(req.body);
    const result = await inviteOrganizationMember(req.user!, req.organizationAccess!, input, req);

    res.status(201).json({
      success: true,
      data: result,
    });
  }),
);

organizationRouter.delete(
  '/:orgId/invitations/:invitationId',
  requireOrganizationAccess(PERMISSION_KEYS.MEMBER_MANAGE),
  requireOrganizationWritable,
  asyncHandler(async (req, res) => {
    const invitation = await revokeOrganizationInvitation(
      req.user!,
      req.organizationAccess!,
      getRouteParam(req, 'invitationId'),
      req,
    );

    res.json({
      success: true,
      data: { invitation },
    });
  }),
);
