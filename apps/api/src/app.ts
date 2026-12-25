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
import { sameOriginGuard } from './middlewares/csrf';
import { errorHandler, notFoundHandler } from './middlewares/error-handler';
import { requestId, type RequestWithId } from './middlewares/request-id';
import { healthRouter } from './modules/health/health.routes';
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

app.use(notFoundHandler);
app.use(errorHandler);
