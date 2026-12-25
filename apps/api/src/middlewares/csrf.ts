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
  const refererOrigin = originOf(req.header('referer'));
  const secFetchSite = req.header('sec-fetch-site');
  const candidate = originHeader && originHeader !== 'null' ? originHeader : refererOrigin;

  // Reject any explicit untrusted browser origin/referer.
  if (candidate && !corsOrigins.includes(candidate)) {
    res.status(403).json({
      success: false,
      error: {
        code: 'CSRF_ORIGIN_MISMATCH',
        message: 'Origin request tidak diizinkan.',
      },
    });
    return;
  }

  // Reject opaque origins (sandboxed iframe/file) and browser-declared cross-site requests.
  if (originHeader === 'null' || (secFetchSite === 'cross-site' && !candidate)) {
    res.status(403).json({
      success: false,
      error: {
        code: 'CSRF_ORIGIN_MISMATCH',
        message: 'Origin request tidak diizinkan.',
      },
    });
    return;
  }

  // Native mobile/desktop clients and CLI tools do not send Origin/Referer/Sec-Fetch-Site.
  // Allow them: session cookies are SameSite=Lax and cross-site browser requests above are rejected.
  next();
};
