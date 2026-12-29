import { logger } from '../lib/logger';
import { cleanupExpiredBatchDownloadJobs } from '../modules/batch-downloads/batch-download.service';

const RUN_INTERVAL_MS = 15 * 60 * 1000;

export function startBatchDownloadCleanupJob() {
  const run = () => {
    void cleanupExpiredBatchDownloadJobs().catch((error) => {
      logger.error({ err: error }, 'batch_download_cleanup_failed');
    });
  };

  run();
  const timer = setInterval(run, RUN_INTERVAL_MS);
  timer.unref();
  return timer;
}
