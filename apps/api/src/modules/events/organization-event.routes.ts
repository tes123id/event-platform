import { createEventRequestSchema, EVENT_STATUSES, PERMISSION_KEYS } from '@event-platform/shared';
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireApproved } from '../../middlewares/auth';
import {
  requireOrganizationAccess,
  requireOrganizationWritable,
} from '../../middlewares/organization';
import { createEvent, listOrganizationEvents } from './event.service';

export const organizationEventRouter = Router({ mergeParams: true });

const listQuerySchema = z.object({
  status: z.union([z.enum(EVENT_STATUSES), z.literal('active')]).optional(),
  search: z.string().trim().max(120).optional(),
  categoryId: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

organizationEventRouter.use(requireAuth, requireApproved);

organizationEventRouter.get(
  '/',
  requireOrganizationAccess(PERMISSION_KEYS.ORGANIZATION_VIEW),
  asyncHandler(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const result = await listOrganizationEvents(req.user!.id, req.organizationAccess!, query);

    res.json({
      success: true,
      data: { items: result.items },
      meta: result.meta,
    });
  }),
);

organizationEventRouter.post(
  '/',
  requireOrganizationAccess(PERMISSION_KEYS.EVENT_CREATE),
  requireOrganizationWritable,
  asyncHandler(async (req, res) => {
    const input = createEventRequestSchema.parse(req.body);
    const event = await createEvent(req.user!, req.organizationAccess!, input, req);

    res.status(201).json({
      success: true,
      data: { event },
    });
  }),
);
