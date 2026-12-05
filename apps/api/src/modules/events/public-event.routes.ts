import {
  publicRegistrationLookupRequestSchema,
  publicRegistrationRequestSchema,
} from '@event-platform/shared';
import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/app-error';
import { verifyTurnstileToken } from '../../lib/captcha';
import { getRouteParam } from '../../lib/params';
import { asyncHandler } from '../../middlewares/async-handler';
import { publicRegistrationLimiter, registrationLookupLimiter } from '../../middlewares/rate-limit';
import {
  getPublicRegistrationForm,
  lookupPublicRegistration,
  registerPublicParticipant,
} from '../registrations/public-registration.service';
import { getPublicEventBySlug, listPublicCategories, listPublicEvents } from './event.service';

export const publicEventRouter = Router();

const listQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  category: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

publicEventRouter.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    res.json({
      success: true,
      data: {
        items: await listPublicCategories(),
      },
    });
  }),
);

publicEventRouter.get(
  '/events',
  asyncHandler(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const result = await listPublicEvents(query);

    res.json({
      success: true,
      data: { items: result.items },
      meta: result.meta,
    });
  }),
);

publicEventRouter.get(
  '/events/:slug/registration-form',
  asyncHandler(async (req, res) => {
    const form = await getPublicRegistrationForm(getRouteParam(req, 'slug'));

    res.json({
      success: true,
      data: { form },
    });
  }),
);

publicEventRouter.post(
  '/events/:slug/register',
  publicRegistrationLimiter,
  asyncHandler(async (req, res) => {
    const input = publicRegistrationRequestSchema.parse(req.body);
    const captchaValid = await verifyTurnstileToken(input.captchaToken, req.ip);

    if (!captchaValid) {
      throw new AppError(
        400,
        'CAPTCHA_INVALID',
        'Verifikasi keamanan gagal. Silakan selesaikan captcha dan coba lagi.',
      );
    }

    const registration = await registerPublicParticipant(getRouteParam(req, 'slug'), input, req);

    res.status(201).json({
      success: true,
      data: { registration },
    });
  }),
);

publicEventRouter.post(
  '/registrations/lookup',
  registrationLookupLimiter,
  asyncHandler(async (req, res) => {
    const input = publicRegistrationLookupRequestSchema.parse(req.body);
    const registration = await lookupPublicRegistration(input);

    res.json({
      success: true,
      data: { registration },
    });
  }),
);

publicEventRouter.get(
  '/events/:slug',
  asyncHandler(async (req, res) => {
    const event = await getPublicEventBySlug(getRouteParam(req, 'slug'));

    res.json({
      success: true,
      data: { event },
    });
  }),
);
