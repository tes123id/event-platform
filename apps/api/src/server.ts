import { app } from './app';
import { env } from './config/env';
import { pool } from './db/client';
import { startBatchDownloadCleanupJob } from './jobs/batch-download-cleanup.job';
import { startEventStatusJob } from './jobs/event-status.job';
import { recoverBatchDownloadJobs } from './modules/batch-downloads/batch-download.service';
import { recoverExportJobs } from './modules/exports/export.service';
import { logger } from './lib/logger';

const server = app.listen(env.PORT, () => {
  logger.info(
    {
      port: env.PORT,
      environment: env.NODE_ENV,
      apiUrl: env.API_URL,
    },
    'Event Management Platform API started',
  );

  startEventStatusJob();
  startBatchDownloadCleanupJob();
  void recoverBatchDownloadJobs().catch((error) => {
    logger.error({ err: error }, 'batch_download_job_recovery_failed');
  });
  void recoverExportJobs().catch((error) => {
    logger.error({ err: error }, 'export_job_recovery_failed');
  });
});

let shuttingDown = false;

function shutdown(signal: string) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  logger.info({ signal }, 'Shutting down gracefully');

  const forceExit = setTimeout(() => {
    logger.error('Graceful shutdown timed out');
    process.exit(1);
  }, 10_000);
  forceExit.unref();

  server.close(async (error) => {
    if (error) {
      logger.error({ err: error }, 'Error while closing HTTP server');
      process.exit(1);
    }

    try {
      await pool.end();
      logger.info('Database pool closed');
      process.exit(0);
    } catch (poolError) {
      logger.error({ err: poolError }, 'Error while closing database pool');
      process.exit(1);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
