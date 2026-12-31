import { Router } from 'express';
import {
  adminAuditLogExportQuerySchema,
  adminAuditLogQuerySchema,
  adminDashboardQuerySchema,
  adminEventsQuerySchema,
  adminOrganizationsQuerySchema,
  adminReportExportQuerySchema,
  exportJobRequestSchema,
  mobileAppUpdateInputSchema,
  platformSettingsSchema,
} from '@event-platform/shared';
import { getRouteParam } from '../../lib/params';
import { isNotifConfigured, listNotifSessions } from '../../lib/notif';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireSuperAdmin } from '../../middlewares/auth';
import {
  adminUsersQuerySchema,
  moderationReasonSchema,
  organizationPermissionSchema,
} from './admin.schemas';
import { listAdminAuditLogs } from './audit.service';
import { buildAdminAuditLogExport } from './audit-export.service';
import {
  createExportJob,
  downloadExportJob,
  getExportJob,
  listExportJobs,
} from '../exports/export.service';
import {
  getAdminEvent,
  listAdminEvents,
  listAdminOrganizations,
  moderateOrganization,
} from './organization-admin.service';
import {
  getMobileAppUpdateConfig,
  updateMobileAppUpdateConfig,
} from '../mobile-app/mobile-app.service';
import { getPlatformSettings, updatePlatformSettings } from './platform-settings.service';
import { buildAdminReportExport } from './report.service';
import {
  getAdminDashboard,
  getAdminUser,
  grantAdminAccess,
  listAdminUsers,
  moderateUser,
  revokeAdminAccess,
  updateUserOrganizationPermission,
} from './admin.service';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireSuperAdmin);

adminRouter.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const query = adminDashboardQuerySchema.parse(req.query);
    res.json({
      success: true,
      data: await getAdminDashboard(query),
    });
  }),
);

adminRouter.get(
  '/organizations',
  asyncHandler(async (req, res) => {
    const query = adminOrganizationsQuerySchema.parse(req.query);
    const result = await listAdminOrganizations(query);
    res.json({
      success: true,
      data: { items: result.items },
      meta: result.meta,
    });
  }),
);

adminRouter.post(
  '/organizations/:id/suspend',
  asyncHandler(async (req, res) => {
    const { reason } = moderationReasonSchema.parse(req.body);
    const organization = await moderateOrganization(
      req.user!.id,
      getRouteParam(req, 'id'),
      'suspend',
      reason,
      req,
    );
    res.json({ success: true, data: { organization } });
  }),
);

adminRouter.post(
  '/organizations/:id/reactivate',
  asyncHandler(async (req, res) => {
    const organization = await moderateOrganization(
      req.user!.id,
      getRouteParam(req, 'id'),
      'reactivate',
      undefined,
      req,
    );
    res.json({ success: true, data: { organization } });
  }),
);

adminRouter.get(
  '/events',
  asyncHandler(async (req, res) => {
    const query = adminEventsQuerySchema.parse(req.query);
    const result = await listAdminEvents(query);
    res.json({
      success: true,
      data: { items: result.items },
      meta: result.meta,
    });
  }),
);

adminRouter.get(
  '/events/:id',
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: { event: await getAdminEvent(getRouteParam(req, 'id')) },
    });
  }),
);

adminRouter.get(
  '/settings',
  asyncHandler(async (_req, res) => {
    res.json({
      success: true,
      data: { settings: await getPlatformSettings() },
    });
  }),
);

adminRouter.patch(
  '/settings',
  asyncHandler(async (req, res) => {
    const input = platformSettingsSchema.parse(req.body);
    res.json({
      success: true,
      data: { settings: await updatePlatformSettings(req.user!.id, input, req) },
    });
  }),
);

adminRouter.get(
  '/mobile-app-update',
  asyncHandler(async (_req, res) => {
    res.json({
      success: true,
      data: { update: await getMobileAppUpdateConfig() },
    });
  }),
);

adminRouter.patch(
  '/mobile-app-update',
  asyncHandler(async (req, res) => {
    const input = mobileAppUpdateInputSchema.parse(req.body);
    res.json({
      success: true,
      data: {
        update: await updateMobileAppUpdateConfig(req.user!.id, input, req),
      },
    });
  }),
);

adminRouter.get(
  '/notification-sessions',
  asyncHandler(async (_req, res) => {
    if (!isNotifConfigured()) {
      res.json({
        success: true,
        data: { items: [], configured: false },
      });
      return;
    }

    const sessions = await listNotifSessions();

    res.json({
      success: true,
      data: {
        configured: true,
        items: sessions.map((session) => ({
          id: session.id,
          name: session.name,
          channel: session.channel,
          status: session.status,
          identifier: session.identifier ?? null,
          lastConnected: session.lastConnected ?? null,
        })),
      },
    });
  }),
);

adminRouter.get(
  '/audit-logs',
  asyncHandler(async (req, res) => {
    const query = adminAuditLogQuerySchema.parse(req.query);
    const result = await listAdminAuditLogs(query);
    res.json({
      success: true,
      data: { items: result.items },
      meta: result.meta,
    });
  }),
);

adminRouter.get(
  '/audit-logs/export',
  asyncHandler(async (req, res) => {
    const query = adminAuditLogExportQuerySchema.parse(req.query);
    const file = await buildAdminAuditLogExport(query, query.format);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.buffer);
  }),
);

adminRouter.post(
  '/exports',
  asyncHandler(async (req, res) => {
    const input = exportJobRequestSchema.parse(req.body);
    const job = await createExportJob(req.user!.id, input);
    res.status(202).json({ success: true, data: { job } });
  }),
);

adminRouter.get(
  '/exports',
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: { items: await listExportJobs(req.user!.id) },
    });
  }),
);

adminRouter.get(
  '/exports/:exportId/download',
  asyncHandler(async (req, res) => {
    const file = await downloadExportJob(req.user!.id, getRouteParam(req, 'exportId'));
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.buffer);
  }),
);

adminRouter.get(
  '/exports/:exportId',
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        job: await getExportJob(req.user!.id, getRouteParam(req, 'exportId')),
      },
    });
  }),
);

adminRouter.get(
  '/reports/overview',
  asyncHandler(async (req, res) => {
    const query = adminDashboardQuerySchema.parse(req.query);
    res.json({
      success: true,
      data: await getAdminDashboard(query),
    });
  }),
);

adminRouter.get(
  '/reports/export',
  asyncHandler(async (req, res) => {
    const query = adminReportExportQuerySchema.parse(req.query);
    const file = await buildAdminReportExport(query, query.format);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.buffer);
  }),
);

adminRouter.get(
  '/users',
  asyncHandler(async (req, res) => {
    const query = adminUsersQuerySchema.parse(req.query);
    const result = await listAdminUsers(query);
    res.json({
      success: true,
      data: { items: result.items },
      meta: result.meta,
    });
  }),
);

adminRouter.get(
  '/users/:id',
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: { user: await getAdminUser(getRouteParam(req, 'id')) },
    });
  }),
);

adminRouter.post(
  '/users/:id/approve',
  asyncHandler(async (req, res) => {
    const user = await moderateUser(
      req.user!.id,
      getRouteParam(req, 'id'),
      'approve',
      undefined,
      req,
    );
    res.json({ success: true, data: { user } });
  }),
);

adminRouter.post(
  '/users/:id/reject',
  asyncHandler(async (req, res) => {
    const { reason } = moderationReasonSchema.parse(req.body);
    const user = await moderateUser(req.user!.id, getRouteParam(req, 'id'), 'reject', reason, req);
    res.json({ success: true, data: { user } });
  }),
);

adminRouter.post(
  '/users/:id/suspend',
  asyncHandler(async (req, res) => {
    const { reason } = moderationReasonSchema.parse(req.body);
    const user = await moderateUser(req.user!.id, getRouteParam(req, 'id'), 'suspend', reason, req);
    res.json({ success: true, data: { user } });
  }),
);

adminRouter.post(
  '/users/:id/reactivate',
  asyncHandler(async (req, res) => {
    const user = await moderateUser(
      req.user!.id,
      getRouteParam(req, 'id'),
      'reactivate',
      undefined,
      req,
    );
    res.json({ success: true, data: { user } });
  }),
);

adminRouter.post(
  '/users/:id/grant-admin',
  asyncHandler(async (req, res) => {
    const user = await grantAdminAccess(req.user!.id, getRouteParam(req, 'id'), req);
    res.json({ success: true, data: { user } });
  }),
);

adminRouter.post(
  '/users/:id/revoke-admin',
  asyncHandler(async (req, res) => {
    const user = await revokeAdminAccess(req.user!, getRouteParam(req, 'id'), req);
    res.json({ success: true, data: { user } });
  }),
);

adminRouter.post(
  '/users/:id/organization-permission',
  asyncHandler(async (req, res) => {
    const input = organizationPermissionSchema.parse(req.body);
    const user = await updateUserOrganizationPermission(
      req.user!.id,
      getRouteParam(req, 'id'),
      input,
      req,
    );
    res.json({ success: true, data: { user } });
  }),
);
