import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import path from 'node:path';
import { db, pool } from './client';

async function main() {
  await db.execute(sql`CREATE EXTENSION IF NOT EXISTS citext`);
  await db.execute(sql`CREATE EXTENSION IF NOT EXISTS pg_trgm`);

  const migrationsFolder = path.resolve(__dirname, '../../drizzle');
  await migrate(db, { migrationsFolder });

  console.log('Database migrations applied.');
}

main()
  .catch((error) => {
    console.error('Migration failed:', error);
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('SASL') || message.includes('password must be a string')) {
      console.error(
        'Periksa DATABASE_URL di .env.production (root) atau apps/api/.env: pastikan berisi password database.',
      );
    }
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
