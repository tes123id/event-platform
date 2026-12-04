import pino from 'pino';
import { env, isProduction, isTest } from '../config/env';

const transport =
  !isProduction && !isTest
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      }
    : undefined;

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      'password',
      'passwordHash',
      'token',
      'qr_token',
      'tokenHash',
      'secret',
    ],
    censor: '[REDACTED]',
  },
  transport,
});
