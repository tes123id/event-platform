import { sql } from 'drizzle-orm';
import { Router } from 'express';
import { db } from '../../db/client';
import { asyncHandler } from '../../middlewares/async-handler';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  res.json({
    success: true,
    data: {
      status: 'ok',
      service: 'event-platform-api',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
    },
  });
});

healthRouter.get(
  '/ready',
  asyncHandler(async (_req, res) => {
    try {
      await db.execute(sql`select 1`);
      res.json({
        success: true,
        data: {
          status: 'ok',
          checks: {
            database: 'ok',
          },
          timestamp: new Date().toISOString(),
        },
      });
    } catch {
      res.status(503).json({
        success: false,
        error: {
          code: 'NOT_READY',
          message: 'Database belum siap menerima koneksi.',
        },
      });
    }
  }),
);
