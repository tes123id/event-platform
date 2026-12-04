import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { env, isTest } from '../config/env';
import { logger } from '../lib/logger';
import * as schema from './schema';

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: isTest ? 2 : 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

pool.on('error', (error) => {
  logger.error({ err: error }, 'Unexpected PostgreSQL pool error');
});

export const db = drizzle(pool, { schema });
