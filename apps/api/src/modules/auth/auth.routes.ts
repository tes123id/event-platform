import { Router } from 'express';
import {
  changeEmailRequestSchema,
  changePasswordRequestSchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  passkeyAuthenticationVerifyRequestSchema,
  passkeyLoginOptionsRequestSchema,
  passkeyRegistrationVerifyRequestSchema,
  registerRequestSchema,
  resetPasswordRequestSchema,
  twoFactorDisableRequestSchema,
  twoFactorEmailDisableRequestSchema,
  twoFactorEnableRequestSchema,
  twoFactorLoginEmailRequestSchema,
  twoFactorLoginRequestSchema,
  updatePhoneRequestSchema,
  updateProfileRequestSchema,
  verificationCodeSchema,
  verifyPasswordRequestSchema,
} from '@event-platform/shared';
import { getRouteParam } from '../../lib/params';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireSuperAdmin } from '../../middlewares/auth';
import {
  changePasswordLimiter,
  forgotPasswordLimiter,
  loginLimiter,
  passkeyLimiter,
  registerLimiter,
  twoFactorLimiter,
  verificationLimiter,
} from '../../middlewares/rate-limit';
import { clearSessionCookie, SESSION_COOKIE, setSessionCookie } from '../../lib/cookies';
import {
  deletePasskey,
  finishPasskeyAuthentication,
  finishPasskeyRegistration,
  listPasskeys,
  startPasskeyAuthentication,
  startPasskeyRegistration,
} from './passkey.service';
import {
  changePassword,
  disableTwoFactor,
  disableTwoFactorEmail,
  enableTwoFactor,
  enableTwoFactorEmail,
  loginUser,
  registerUser,
  requestEmailVerification,
  requestPasswordReset,
  resetPassword,
  revokeSession,
  sendPhoneVerification,
  sendTwoFactorEmailSetupCode,
  sendTwoFactorLoginEmail,
  startTwoFactorSetup,
  updatePhone,
  updateProfile,
  verifyCurrentPassword,
  verifyEmailVerification,
  verifyPhoneVerification,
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

authRouter.get(
  '/passkeys',
  requireAuth,
  asyncHandler(async (req, res) => {
    const items = await listPasskeys(req.user!.id);
    res.json({ success: true, data: { items } });
  }),
);

authRouter.post(
  '/passkeys/register/options',
  requireAuth,
  passkeyLimiter,
  asyncHandler(async (req, res) => {
    const result = await startPasskeyRegistration(req.user!);
    res.json({ success: true, data: result });
  }),
);

authRouter.post(
  '/passkeys/register/verify',
  requireAuth,
  passkeyLimiter,
  asyncHandler(async (req, res) => {
    const input = passkeyRegistrationVerifyRequestSchema.parse(req.body);
    const passkey = await finishPasskeyRegistration(req.user!, input);
    res.status(201).json({ success: true, data: { passkey } });
  }),
);

authRouter.delete(
  '/passkeys/:passkeyId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await deletePasskey(req.user!, getRouteParam(req, 'passkeyId'));
    res.json({ success: true, data: result });
  }),
);

authRouter.post(
  '/passkeys/login/options',
  passkeyLimiter,
  asyncHandler(async (req, res) => {
    const input = passkeyLoginOptionsRequestSchema.parse(req.body ?? {});
    const result = await startPasskeyAuthentication(input);
    res.json({ success: true, data: result });
  }),
);

authRouter.post(
  '/passkeys/login/verify',
  passkeyLimiter,
  asyncHandler(async (req, res) => {
    const input = passkeyAuthenticationVerifyRequestSchema.parse(req.body);
    const result = await finishPasskeyAuthentication(input, {
      ip: req.ip,
      userAgent: req.get('user-agent'),
    });
    setSessionCookie(res, result.token);
    res.json({ success: true, data: { user: result.user } });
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
  '/2fa/email/send',
  twoFactorLimiter,
  asyncHandler(async (req, res) => {
    const input = twoFactorLoginEmailRequestSchema.parse(req.body);
    const result = await sendTwoFactorLoginEmail(input.challengeToken, req);
    res.json({ success: true, data: result });
  }),
);

authRouter.post(
  '/verify-password',
  requireAuth,
  changePasswordLimiter,
  asyncHandler(async (req, res) => {
    const input = verifyPasswordRequestSchema.parse(req.body);
    await verifyCurrentPassword(req.user!, input.password);
    res.json({ success: true, data: { valid: true } });
  }),
);

authRouter.patch(
  '/profile',
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = updateProfileRequestSchema.parse(req.body);
    const user = await updateProfile(req.user!, input, req);
    res.json({ success: true, data: { user } });
  }),
);

authRouter.post(
  '/profile/email/send-code',
  requireAuth,
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const input = changeEmailRequestSchema.parse(req.body);
    const result = await requestEmailVerification(req.user!, input, req);
    res.json({
      success: true,
      data: {
        ...result,
        message: `Kode verifikasi dikirim ke ${result.email}.`,
      },
    });
  }),
);

authRouter.post(
  '/profile/email/verify',
  requireAuth,
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const code = verificationCodeSchema.parse(req.body.code);
    const user = await verifyEmailVerification(req.user!, code, req);
    res.json({
      success: true,
      data: {
        user,
        message: 'Email berhasil diverifikasi.',
      },
    });
  }),
);

authRouter.patch(
  '/profile/phone',
  requireAuth,
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const input = updatePhoneRequestSchema.parse(req.body);
    const result = await updatePhone(req.user!, input, req);
    res.json({
      success: true,
      data: {
        ...result,
        message: result.alreadyVerified
          ? 'Nomor WhatsApp sudah terverifikasi.'
          : result.sent
            ? `Kode verifikasi dikirim ke WhatsApp ${result.phone}.`
            : 'Nomor tersimpan, tetapi kode verifikasi gagal dikirim. Periksa integrasi WhatsApp lalu kirim ulang.',
      },
    });
  }),
);

authRouter.post(
  '/profile/phone/send-code',
  requireAuth,
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const result = await sendPhoneVerification(req.user!, req);
    res.json({
      success: true,
      data: {
        ...result,
        message: `Kode verifikasi dikirim ke WhatsApp ${result.phone}.`,
      },
    });
  }),
);

authRouter.post(
  '/profile/phone/verify',
  requireAuth,
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const code = verificationCodeSchema.parse(req.body.code);
    const user = await verifyPhoneVerification(req.user!, code, req);
    res.json({
      success: true,
      data: {
        user,
        message: 'Nomor WhatsApp berhasil diverifikasi.',
      },
    });
  }),
);

authRouter.post(
  '/2fa/email/setup',
  requireAuth,
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const result = await sendTwoFactorEmailSetupCode(req.user!, req);
    res.json({ success: true, data: result });
  }),
);

authRouter.post(
  '/2fa/email/enable',
  requireAuth,
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const code = verificationCodeSchema.parse(req.body.code);
    const user = await enableTwoFactorEmail(req.user!, code, req);
    res.json({ success: true, data: { user } });
  }),
);

authRouter.post(
  '/2fa/email/disable',
  requireAuth,
  verificationLimiter,
  asyncHandler(async (req, res) => {
    const input = twoFactorEmailDisableRequestSchema.parse(req.body);
    const user = await disableTwoFactorEmail(req.user!, input.password, req);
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
