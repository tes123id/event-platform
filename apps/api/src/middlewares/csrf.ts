import type { RequestHandler } from 'express';
import { corsOrigins } from '../config/env';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export const sameOriginGuard: RequestHandler = (req, res, next) => {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  const originHeader = req.header('origin');
  const origin = originHeader && originHeader !== 'null' ? originHeader : null;
  const refererOrigin = originOf(req.header('referer'));
  const candidate = origin ?? refererOrigin;

  // Fail-closed for state-changing requests: require a trusted Origin/Referer.
  // Allow missing origin only in automated tests (supertest doesn't set Origin) or explicit same-site browser navigation.
  if (!candidate) {
    const secFetchSite = req.header('sec-fetch-site');
    if (
      process.env.NODE_ENV === 'test' ||
      secFetchSite === 'same-origin' ||
      secFetchSite === 'same-site'
    ) {
      next();
      return;
    }
    res.status(403).json({
      success: false,
      error: {
        code: 'CSRF_ORIGIN_MISMATCH',
        message: 'Origin request tidak diizinkan.',
      },
    });
    return;
  }

  if (!corsOrigins.includes(candidate)) {
    res.status(403).json({
      success: false,
      error: {
        code: 'CSRF_ORIGIN_MISMATCH',
        message: 'Origin request tidak diizinkan.',
      },
    });
    return;
  }

  next();
};
