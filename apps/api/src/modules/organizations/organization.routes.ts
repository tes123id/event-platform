import {
  createCustomRoleRequestSchema,
  createOrganizationRequestSchema,
  inviteMemberRequestSchema,
  participantMergeRequestSchema,
  PERMISSION_KEYS,
  reportRangeQuerySchema,
  transferOwnerRequestSchema,
  updateCustomRoleRequestSchema,
  updateMemberRoleRequestSchema,
  updateOrganizationRequestSchema,
} from '@event-platform/shared';
import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/app-error';
import { imageUploadMiddleware } from '../../lib/image-upload';
import { getRouteParam } from '../../lib/params';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireApproved } from '../../middlewares/auth';
import {
  requireOrganizationAccess,
  requireOrganizationOwner,
  requireOrganizationWritable,
} from '../../middlewares/organization';
import {
  createOrganization,
  deleteOrganizationLogo,
  getOrganizationCreationAccess,
  getOrganizationDetail,
  getOrganizationInvitationLink,
  inviteOrganizationMember,
  listOrganizationInvitations,
  listOrganizationMembers,
  listUserOrganizations,
  removeOrganizationMember,
  revokeOrganizationInvitation,
  transferOrganizationOwner,
  updateOrganization,
  updateOrganizationMemberRole,
  uploadOrganizationLogo,
} from './organization.service';
import {
  createOrganizationRole,
  deleteOrganizationRole,
  listOrganizationRoles,
  updateOrganizationRole,
} from './organization-role.service';
import {
  listOrganizationParticipants,
  mergeOrganizationParticipants,
} from './organization-participant.service';
import { getOrganizationDashboard } from '../reports/report.service';

export const organizationRouter = Router();

const participantListQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

organizationRouter.use(requireAuth, requireApproved);

organizationRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        items: await listUserOrganizations(req.user!.id),
        creationAccess: await getOrganizationCreationAccess(req.user!),
      },
    });
  }),
);

organizationRouter.get(
  '/creation-access',
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        creationAccess: await getOrganizationCreationAccess(req.user!),
      },
    });
  }),
);

organizationRouter.post(
  '/',
  asyncHandler(async (req, res) => {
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

organizationRouter.post(
  '/:orgId/logo',
  requireOrganizationAccess(PERMISSION_KEYS.ORGANIZATION_MANAGE),
  requireOrganizationWritable,
  imageUploadMiddleware('Logo harus berupa gambar PNG, JPG, atau WebP.').single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError(422, 'FILE_REQUIRED', 'Pilih file logo organisasi.');
    }

    const organization = await uploadOrganizationLogo(
      req.user!,
      req.organizationAccess!,
      req.file,
      req,
    );

    res.json({ success: true, data: { organization } });
  }),
);

organizationRouter.delete(
  '/:orgId/logo',
  requireOrganizationAccess(PERMISSION_KEYS.ORGANIZATION_MANAGE),
  requireOrganizationWritable,
  asyncHandler(async (req, res) => {
    const organization = await deleteOrganizationLogo(req.user!, req.organizationAccess!, req);

    res.json({ success: true, data: { organization } });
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
  '/:orgId/participants',
  requireOrganizationAccess(PERMISSION_KEYS.PARTICIPANT_MERGE),
  asyncHandler(async (req, res) => {
    const query = participantListQuerySchema.parse(req.query);
    const result = await listOrganizationParticipants(req.organizationAccess!, query);

    res.json({
      success: true,
      data: { items: result.items },
      meta: {
        page: query.page,
        limit: query.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / query.limit),
      },
    });
  }),
);

organizationRouter.post(
  '/:orgId/participants/merge',
  requireOrganizationAccess(PERMISSION_KEYS.PARTICIPANT_MERGE),
  requireOrganizationWritable,
  asyncHandler(async (req, res) => {
    const input = participantMergeRequestSchema.parse(req.body);
    const result = await mergeOrganizationParticipants(
      req.user!.id,
      req.organizationAccess!,
      input,
      req,
    );

    res.json({
      success: true,
      data: result,
    });
  }),
);

organizationRouter.get(
  '/:orgId/roles',
  requireOrganizationAccess(PERMISSION_KEYS.MEMBER_MANAGE),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        items: await listOrganizationRoles(req.organizationAccess!.organization.id),
      },
    });
  }),
);

organizationRouter.post(
  '/:orgId/roles',
  requireOrganizationAccess(PERMISSION_KEYS.MEMBER_MANAGE),
  requireOrganizationWritable,
  asyncHandler(async (req, res) => {
    const input = createCustomRoleRequestSchema.parse(req.body);
    const role = await createOrganizationRole(req.user!, req.organizationAccess!, input, req);

    res.status(201).json({
      success: true,
      data: { role },
    });
  }),
);

organizationRouter.patch(
  '/:orgId/roles/:roleId',
  requireOrganizationAccess(PERMISSION_KEYS.MEMBER_MANAGE),
  requireOrganizationWritable,
  asyncHandler(async (req, res) => {
    const input = updateCustomRoleRequestSchema.parse(req.body);
    const role = await updateOrganizationRole(
      req.user!,
      req.organizationAccess!,
      getRouteParam(req, 'roleId'),
      input,
      req,
    );

    res.json({
      success: true,
      data: { role },
    });
  }),
);

organizationRouter.delete(
  '/:orgId/roles/:roleId',
  requireOrganizationAccess(PERMISSION_KEYS.MEMBER_MANAGE),
  requireOrganizationWritable,
  asyncHandler(async (req, res) => {
    await deleteOrganizationRole(
      req.user!,
      req.organizationAccess!,
      getRouteParam(req, 'roleId'),
      req,
    );

    res.json({
      success: true,
      data: { removed: true },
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

organizationRouter.get(
  '/:orgId/invitations/:invitationId/link',
  requireOrganizationAccess(PERMISSION_KEYS.MEMBER_MANAGE),
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: await getOrganizationInvitationLink(
        req.organizationAccess!,
        getRouteParam(req, 'invitationId'),
      ),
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
