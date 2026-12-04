import { Router } from 'express';
import {
  adminAuditLogQuerySchema,
  adminDashboardQuerySchema,
  adminReportExportQuerySchema,
} from '@event-platform/shared';
import { getRouteParam } from '../../lib/params';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireSuperAdmin } from '../../middlewares/auth';
import { adminUsersQuerySchema, moderationReasonSchema } from './admin.schemas';
import { listAdminAuditLogs } from './audit.service';
import { buildAdminReportExport } from './report.service';
import { getAdminDashboard, getAdminUser, listAdminUsers, moderateUser } from './admin.service';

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
