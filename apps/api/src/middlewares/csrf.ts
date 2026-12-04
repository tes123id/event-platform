import type { RequestHandler } from 'express';
import { corsOrigins } from '../config/env';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export const sameOriginGuard: RequestHandler = (req, res, next) => {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  const origin = req.header('origin');

  // Request non-browser (mis. CLI/test) tidak mengirim Origin.
  if (!origin || corsOrigins.includes(origin)) {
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
};
