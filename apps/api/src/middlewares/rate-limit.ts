import type { Request, Response } from 'express';
import rateLimit from 'express-rate-limit';

function jsonRateLimit(message: string) {
  return {
    standardHeaders: 'draft-8' as const,
    legacyHeaders: false,
    handler: (_req: Request, res: Response) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message,
        },
      });
    },
  };
}

export const loginLimiter = rateLimit({
  windowMs: 60_000,
  limit: 10,
  skipSuccessfulRequests: true,
  ...jsonRateLimit('Terlalu banyak percobaan login. Silakan coba lagi sebentar.'),
});

export const registerLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: 10,
  ...jsonRateLimit('Terlalu banyak pendaftaran. Silakan coba lagi nanti.'),
});

export const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 5,
  ...jsonRateLimit('Terlalu banyak permintaan reset password. Silakan coba lagi nanti.'),
});

export const changePasswordLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 5,
  skipSuccessfulRequests: true,
  ...jsonRateLimit('Terlalu banyak percobaan perubahan password. Silakan coba lagi nanti.'),
});

export const twoFactorLimiter = rateLimit({
  windowMs: 5 * 60_000,
  limit: 10,
  ...jsonRateLimit('Terlalu banyak percobaan verifikasi 2FA. Silakan coba lagi nanti.'),
});

export const verificationLimiter = rateLimit({
  windowMs: 10 * 60_000,
  limit: 15,
  skipSuccessfulRequests: true,
  ...jsonRateLimit('Terlalu banyak permintaan verifikasi. Silakan coba lagi nanti.'),
});

export const announcementLimiter = rateLimit({
  windowMs: 10 * 60_000,
  limit: 5,
  ...jsonRateLimit('Terlalu banyak pengumuman dikirim. Silakan coba lagi nanti.'),
});

export const publicRegistrationLimiter = rateLimit({
  windowMs: 60 * 60_000,
  limit: 20,
  ...jsonRateLimit('Terlalu banyak registrasi dari alamat ini. Silakan coba lagi nanti.'),
});

export const registrationLookupLimiter = rateLimit({
  windowMs: 60_000,
  limit: 10,
  ...jsonRateLimit('Terlalu banyak pencarian status. Silakan coba lagi sebentar.'),
});

export const passkeyLimiter = rateLimit({
  windowMs: 10 * 60_000,
  limit: 30,
  ...jsonRateLimit('Terlalu banyak percobaan passkey. Silakan coba lagi nanti.'),
});
