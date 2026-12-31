import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// Load env from apps/api/.env (development). In production CLI scripts such as
// db:migrate/db:seed may run without apps/api/.env, so fall back to the root
// .env.production file used by PM2.
const apiRoot = path.resolve(__dirname, '../..');
const repoRoot = path.resolve(apiRoot, '../..');
const envCandidates = [
  path.join(apiRoot, '.env'),
  path.join(repoRoot, '.env.production'),
  path.join(repoRoot, '.env'),
];
const envPath = envCandidates.find((candidate) => fs.existsSync(candidate));

if (envPath) {
  dotenv.config({ path: envPath, quiet: true });
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1).default('postgresql://localhost:5432/event_platform'),
  APP_URL: z.string().min(1).default('http://localhost:5173'),
  API_URL: z.string().min(1).default('http://localhost:3000/api/v1'),
  CORS_ORIGINS: z.string().min(1).default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  COOKIE_SECRET: z.string().min(16).default('dev-only-cookie-secret-change-me'),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === 'true')),
  SESSION_IDLE_TIMEOUT_MINUTES: z.coerce
    .number()
    .int()
    .min(1)
    .max(60 * 24 * 30)
    .default(1440),
  QR_TOKEN_SECRET: z.string().min(16).default('dev-only-qr-secret-change-me'),
  WEBAUTHN_RP_ID: z.string().trim().min(1).optional(),
  WEBAUTHN_RP_NAME: z.string().trim().min(1).max(100).optional(),
  WEBAUTHN_ORIGINS: z.string().optional(),
  SUPER_ADMIN_EMAIL: z
    .string()
    .refine((value) => value.includes('@'), 'SUPER_ADMIN_EMAIL tidak valid')
    .optional(),
  SUPER_ADMIN_PASSWORD: z.string().min(10).optional(),
  SUPER_ADMIN_NAME: z.string().min(1).default('Super Admin'),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  UPLOAD_DIR: z.string().min(1).default('uploads'),
  BATCH_DOWNLOAD_DIR: z.string().min(1).default('tmp/batch-downloads'),
  TURNSTILE_SECRET_KEY: z.string().optional(),
  NOTIF_API_URL: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().url().optional(),
  ),
  NOTIF_API_KEY: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().min(1).optional(),
  ),
  WHATSAPP_DEFAULT_COUNTRY_CODE: z
    .string()
    .regex(/^\d{1,4}$/)
    .default('62'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:');
  console.error(JSON.stringify(parsed.error.issues, null, 2));
  process.exit(1);
}

export const env = parsed.data;

export const corsOrigins = env.CORS_ORIGINS.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export const isProduction = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';

export function isEnvSuperAdminEmail(email: string): boolean {
  const configured = env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  return Boolean(configured && email.trim().toLowerCase() === configured);
}
