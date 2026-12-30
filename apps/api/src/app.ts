import { mkdirSync } from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { corsOrigins, env, isProduction } from './config/env';
import { logger } from './lib/logger';
import { asyncHandler } from './middlewares/async-handler';
import { sameOriginGuard } from './middlewares/csrf';
import { errorHandler, notFoundHandler } from './middlewares/error-handler';
import { requestId, type RequestWithId } from './middlewares/request-id';
import { healthRouter } from './modules/health/health.routes';
import { getMobileAppUpdateConfig } from './modules/mobile-app/mobile-app.service';
import { apiRouter } from './routes';

export const app = express();

app.disable('x-powered-by');

if (isProduction) {
  app.set('trust proxy', 1);
}

app.use(requestId);

app.use(
  pinoHttp({
    logger,
    genReqId: (req) => (req as RequestWithId).id,
    autoLogging: {
      ignore: (req) => req.url === '/health' || req.url === '/health/ready',
    },
  }),
);

app.use(helmet());
app.use(
  cors({
    origin: corsOrigins,
    credentials: true,
  }),
);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser(env.COOKIE_SECRET));

const uploadRoot = path.resolve(env.UPLOAD_DIR);
mkdirSync(uploadRoot, { recursive: true });
app.use(
  '/uploads',
  express.static(uploadRoot, {
    index: false,
    dotfiles: 'deny',
    maxAge: '1h',
  }),
);

app.use('/health', healthRouter);

const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Terlalu banyak request. Silakan coba lagi.',
      },
    });
  },
});

const authApiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Terlalu banyak request auth. Silakan coba lagi.',
      },
    });
  },
});

app.use('/api', sameOriginGuard);
app.use('/api/v1/auth', authApiLimiter);
app.use('/api', apiLimiter);

app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

app.use('/api/v1', apiRouter);

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

app.get(
  '/get-app',
  asyncHandler(async (_req, res) => {
    const config = await getMobileAppUpdateConfig();
    res.setHeader('Cache-Control', 'no-store');

    if (!config.enabled || !isHttpUrl(config.downloadUrl)) {
      res
        .status(404)
        .type('html')
        .send(
          '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Aplikasi belum tersedia</title></head><body><main style="max-width:560px;margin:40px auto;padding:0 20px;font-family:system-ui,sans-serif"><h1>Aplikasi mobile belum tersedia</h1><p>Link download aplikasi belum diatur oleh admin.</p></main></body></html>',
        );
      return;
    }

    res.redirect(302, config.downloadUrl);
  }),
);

app.use(notFoundHandler);
app.use(errorHandler);
