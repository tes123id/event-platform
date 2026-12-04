import { Router } from 'express';
import { getRouteParam } from '../../lib/params';
import { asyncHandler } from '../../middlewares/async-handler';
import { getPublicTicket } from './qr.service';

export const publicTicketRouter = Router();

publicTicketRouter.get(
  '/:token',
  asyncHandler(async (req, res) => {
    const ticket = await getPublicTicket(getRouteParam(req, 'token'));

    res.json({
      success: true,
      data: { ticket },
    });
  }),
);
