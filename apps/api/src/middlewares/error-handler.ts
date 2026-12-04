import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../lib/app-error';
import { logger } from '../lib/logger';

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.path} tidak ditemukan.`,
    },
  });
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (res.headersSent) {
    return;
  }

  if (err instanceof ZodError) {
    res.status(422).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Data yang dikirim tidak valid.',
        details: err.issues,
      },
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
    return;
  }

  if ((err as { type?: string }).type === 'entity.parse.failed') {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Body request bukan JSON yang valid.',
      },
    });
    return;
  }

  if ((err as { code?: string }).code === 'LIMIT_FILE_SIZE') {
    res.status(422).json({
      success: false,
      error: {
        code: 'FILE_TOO_LARGE',
        message: 'Ukuran file melebihi batas yang diizinkan.',
      },
    });
    return;
  }

  if ((err as { code?: string }).code?.startsWith('LIMIT_')) {
    res.status(422).json({
      success: false,
      error: {
        code: 'INVALID_UPLOAD',
        message: 'File upload tidak valid.',
      },
    });
    return;
  }

  logger.error({ err }, 'unhandled_error');

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Terjadi kesalahan internal. Silakan coba lagi.',
    },
  });
};
