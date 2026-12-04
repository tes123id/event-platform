import { globalSearchQuerySchema } from '@event-platform/shared';
import { Router } from 'express';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireApproved } from '../../middlewares/auth';
import { globalSearch } from './search.service';

export const searchRouter = Router();

searchRouter.use(requireAuth, requireApproved);

searchRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const query = globalSearchQuerySchema.parse(req.query);
    res.json({
      success: true,
      data: await globalSearch(req.user!.id, query.q, req.user!.isSuperAdmin),
    });
  }),
);
