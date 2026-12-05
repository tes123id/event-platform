import type { AdminAuditLogExportQuery, ExportJob, ExportJobRequest } from '@event-platform/shared';
import { desc, eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { exportJobs } from '../../db/schema';
import { NotFoundError } from '../../lib/app-error';
import { logger } from '../../lib/logger';
import { buildAdminAuditLogExport } from '../admin/audit-export.service';
import { buildAdminReportExport } from '../admin/report.service';

type ExportJobRow = typeof exportJobs.$inferSelect;

function toExportJob(row: ExportJobRow): ExportJob {
  return {
    id: row.id,
    type: row.type as ExportJob['type'],
    format: row.format as ExportJob['format'],
    status: row.status,
    filename: row.filename,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
  };
}

export async function createExportJob(userId: string, input: ExportJobRequest): Promise<ExportJob> {
  const rows = await db
    .insert(exportJobs)
    .values({
      userId,
      type: input.type,
      format: input.format,
      filters: input.filters,
      status: 'pending',
    })
    .returning();
  const job = rows[0];

  if (!job) {
    throw new Error('Gagal membuat export job.');
  }

  void processExportJob(job.id);

  return toExportJob(job);
}

export async function processExportJob(jobId: string): Promise<void> {
  const rows = await db.select().from(exportJobs).where(eq(exportJobs.id, jobId)).limit(1);
  const job = rows[0];

  if (!job || job.status !== 'pending') {
    return;
  }

  await db
    .update(exportJobs)
    .set({ status: 'processing', startedAt: new Date(), errorMessage: null })
    .where(eq(exportJobs.id, job.id));

  try {
    const filters = job.filters as {
      search?: string;
      action?: string;
      entityType?: string;
      organizationId?: string;
      dateFrom?: string;
      dateTo?: string;
    };
    const format = job.format === 'xlsx' ? 'xlsx' : 'csv';
    let file: { buffer: Buffer; filename: string; contentType: string };

    if (job.type === 'admin_report') {
      file = await buildAdminReportExport(
        { dateFrom: filters.dateFrom, dateTo: filters.dateTo },
        format,
      );
    } else if (job.type === 'audit_log') {
      const query: AdminAuditLogExportQuery = {
        format,
        search: filters.search,
        action: filters.action,
        entityType: filters.entityType,
        organizationId: filters.organizationId,
        dateFrom: filters.dateFrom,
        dateTo: filters.dateTo,
      };
      file = await buildAdminAuditLogExport(query, format);
    } else {
      throw new Error('Tipe export tidak didukung.');
    }

    await db
      .update(exportJobs)
      .set({
        status: 'completed',
        filename: file.filename,
        contentType: file.contentType,
        dataBase64: file.buffer.toString('base64'),
        completedAt: new Date(),
      })
      .where(eq(exportJobs.id, job.id));
  } catch (error) {
    logger.error({ err: error, exportJobId: job.id }, 'export_job_failed');
    await db
      .update(exportJobs)
      .set({
        status: 'failed',
        errorMessage: error instanceof Error ? error.message.slice(0, 500) : 'Export gagal.',
        completedAt: new Date(),
      })
      .where(eq(exportJobs.id, job.id));
  }
}

export async function listExportJobs(userId: string): Promise<ExportJob[]> {
  const rows = await db
    .select()
    .from(exportJobs)
    .where(eq(exportJobs.userId, userId))
    .orderBy(desc(exportJobs.createdAt))
    .limit(30);

  return rows.map(toExportJob);
}

export async function getExportJob(userId: string, jobId: string): Promise<ExportJob> {
  const rows = await db.select().from(exportJobs).where(eq(exportJobs.id, jobId)).limit(1);
  const job = rows[0];

  if (!job || job.userId !== userId) {
    throw new NotFoundError('Export job tidak ditemukan.');
  }

  return toExportJob(job);
}

export async function downloadExportJob(
  userId: string,
  jobId: string,
): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
  const rows = await db.select().from(exportJobs).where(eq(exportJobs.id, jobId)).limit(1);
  const job = rows[0];

  if (!job || job.userId !== userId) {
    throw new NotFoundError('Export job tidak ditemukan.');
  }

  if (job.status !== 'completed' || !job.dataBase64 || !job.filename || !job.contentType) {
    throw new NotFoundError('File export belum tersedia.');
  }

  return {
    buffer: Buffer.from(job.dataBase64, 'base64'),
    filename: job.filename,
    contentType: job.contentType,
  };
}

export async function recoverExportJobs(): Promise<void> {
  await db
    .update(exportJobs)
    .set({
      status: 'failed',
      errorMessage: 'Export terhenti karena server restart. Silakan buat ulang.',
      completedAt: new Date(),
    })
    .where(eq(exportJobs.status, 'processing'));

  const pendingRows = await db
    .select({ id: exportJobs.id })
    .from(exportJobs)
    .where(eq(exportJobs.status, 'pending'))
    .limit(20);

  for (const row of pendingRows) {
    void processExportJob(row.id);
  }
}
