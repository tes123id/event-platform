import { Router } from 'express';
import {
  changePasswordRequestSchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  registerRequestSchema,
  resetPasswordRequestSchema,
  twoFactorDisableRequestSchema,
  twoFactorEnableRequestSchema,
  twoFactorLoginRequestSchema,
} from '@event-platform/shared';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireSuperAdmin } from '../../middlewares/auth';
import {
  changePasswordLimiter,
  forgotPasswordLimiter,
  loginLimiter,
  registerLimiter,
  twoFactorLimiter,
} from '../../middlewares/rate-limit';
import { clearSessionCookie, SESSION_COOKIE, setSessionCookie } from '../../lib/cookies';
import {
  changePassword,
  disableTwoFactor,
  enableTwoFactor,
  loginUser,
  registerUser,
  requestPasswordReset,
  resetPassword,
  revokeSession,
  startTwoFactorSetup,
  verifyTwoFactorLogin,
} from './auth.service';

export const authRouter = Router();

authRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

function getToken(cookies: Record<string, unknown> | undefined): string | undefined {
  const token = cookies?.[SESSION_COOKIE];
  return typeof token === 'string' ? token : undefined;
}

authRouter.post(
  '/register',
  registerLimiter,
  asyncHandler(async (req, res) => {
    const input = registerRequestSchema.parse(req.body);
    const { user, token } = await registerUser(input, {
      ip: req.ip,
      userAgent: req.get('user-agent'),
    });

    setSessionCookie(res, token);
    res.status(201).json({
      success: true,
      data: { user },
    });
  }),
);

authRouter.post(
  '/login',
  loginLimiter,
  asyncHandler(async (req, res) => {
    const input = loginRequestSchema.parse(req.body);
    const result = await loginUser(input, {
      ip: req.ip,
      userAgent: req.get('user-agent'),
    });

    if ('token' in result) {
      setSessionCookie(res, result.token);
    }

    res.json({
      success: true,
      data: result,
    });
  }),
);

authRouter.post(
  '/forgot-password',
  forgotPasswordLimiter,
  asyncHandler(async (req, res) => {
    const input = forgotPasswordRequestSchema.parse(req.body);
    await requestPasswordReset(input, req);

    res.json({
      success: true,
      data: {
        message:
          'Jika email terdaftar, tautan reset password telah dikirim. Periksa inbox dan folder spam.',
      },
    });
  }),
);

authRouter.post(
  '/reset-password',
  forgotPasswordLimiter,
  asyncHandler(async (req, res) => {
    const input = resetPasswordRequestSchema.parse(req.body);
    await resetPassword(input, req);

    res.json({
      success: true,
      data: {
        message: 'Password berhasil diperbarui. Silakan login dengan password baru.',
      },
    });
  }),
);

authRouter.post(
  '/change-password',
  requireAuth,
  changePasswordLimiter,
  asyncHandler(async (req, res) => {
    const input = changePasswordRequestSchema.parse(req.body);
    await changePassword(
      req.user!,
      input,
      getToken(req.cookies as Record<string, unknown> | undefined),
      req,
    );

    res.json({
      success: true,
      data: {
        message: 'Password berhasil diperbarui. Sesi lain telah dikeluarkan.',
      },
    });
  }),
);

authRouter.post(
  '/2fa/verify',
  twoFactorLimiter,
  asyncHandler(async (req, res) => {
    const input = twoFactorLoginRequestSchema.parse(req.body);
    const { user, token } = await verifyTwoFactorLogin(
      input.challengeToken,
      input.code,
      {
        ip: req.ip,
        userAgent: req.get('user-agent'),
      },
      req,
    );

    setSessionCookie(res, token);
    res.json({ success: true, data: { user } });
  }),
);

authRouter.post(
  '/2fa/setup',
  requireAuth,
  requireSuperAdmin,
  asyncHandler(async (req, res) => {
    const setup = await startTwoFactorSetup(req.user!);
    res.json({ success: true, data: setup });
  }),
);

authRouter.post(
  '/2fa/enable',
  requireAuth,
  requireSuperAdmin,
  twoFactorLimiter,
  asyncHandler(async (req, res) => {
    const input = twoFactorEnableRequestSchema.parse(req.body);
    const result = await enableTwoFactor(req.user!, input.code, req);
    res.json({ success: true, data: result });
  }),
);

authRouter.post(
  '/2fa/disable',
  requireAuth,
  requireSuperAdmin,
  twoFactorLimiter,
  asyncHandler(async (req, res) => {
    const input = twoFactorDisableRequestSchema.parse(req.body);
    await disableTwoFactor(req.user!, input.password, input.code, req);
    res.json({ success: true, data: { disabled: true } });
  }),
);

authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    await revokeSession(getToken(req.cookies as Record<string, unknown> | undefined));
    clearSessionCookie(res);
    res.json({
      success: true,
      data: { loggedOut: true },
    });
  }),
);

authRouter.get('/me', (req, res) => {
  // Endpoint bootstrap sesi: 200 + user null lebih ramah untuk SPA
  // dibanding 401 setiap kali halaman dibuka tanpa cookie.
  res.json({
    success: true,
    data: { user: req.user ?? null },
  });
});
