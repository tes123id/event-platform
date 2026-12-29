import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { events } from './events';
import { users } from './identity';

export const batchDownloadJobStatusEnum = pgEnum('batch_download_job_status', [
  'pending',
  'processing',
  'completed',
  'failed',
  'cancelled',
]);

export const batchDownloadJobs = pgTable(
  'batch_download_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    status: batchDownloadJobStatusEnum('status').notNull().default('pending'),
    totalCount: integer('total_count').notNull().default(0),
    processedCount: integer('processed_count').notNull().default(0),
    failedCount: integer('failed_count').notNull().default(0),
    filename: text('filename'),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    index('batch_download_jobs_event_created_idx').on(table.eventId, table.createdAt),
    index('batch_download_jobs_status_idx').on(table.status),
    index('batch_download_jobs_expires_idx').on(table.expiresAt),
  ],
);
