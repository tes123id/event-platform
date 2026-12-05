import type { AdminAuditLogExportQuery, AuditLogEntry } from '@event-platform/shared';
import { buildCsv, buildXlsx, exportFilename, type ExportColumn } from '../../lib/export';
import { listAdminAuditLogsForExport } from './audit.service';

function auditColumns(): ExportColumn<AuditLogEntry>[] {
  return [
    { header: 'Waktu', key: 'createdAt', width: 22, value: (row) => row.createdAt },
    {
      header: 'Aktor',
      key: 'actorName',
      width: 24,
      value: (row) => row.actor?.name ?? 'Sistem',
    },
    {
      header: 'Email aktor',
      key: 'actorEmail',
      width: 28,
      value: (row) => row.actor?.email ?? '',
    },
    { header: 'Aksi', key: 'action', width: 32, value: (row) => row.action },
    { header: 'Entity', key: 'entityType', width: 20, value: (row) => row.entityType },
    { header: 'Entity ID', key: 'entityId', width: 38, value: (row) => row.entityId },
    {
      header: 'Organisasi',
      key: 'organizationName',
      width: 26,
      value: (row) => row.organization?.name ?? '',
    },
    { header: 'IP', key: 'ip', width: 18, value: (row) => row.ip ?? '' },
    {
      header: 'User agent',
      key: 'userAgent',
      width: 40,
      value: (row) => row.userAgent ?? '',
    },
    {
      header: 'Data sebelum',
      key: 'beforeData',
      width: 50,
      value: (row) => (row.beforeData ? JSON.stringify(row.beforeData) : ''),
    },
    {
      header: 'Data sesudah',
      key: 'afterData',
      width: 50,
      value: (row) => (row.afterData ? JSON.stringify(row.afterData) : ''),
    },
  ];
}

export async function buildAdminAuditLogExport(
  query: AdminAuditLogExportQuery,
  format: 'csv' | 'xlsx',
): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
  const items = await listAdminAuditLogsForExport({ ...query, page: 1, limit: 100 });
  const columns = auditColumns();
  const filename = exportFilename(
    `audit-log${query.dateFrom ? `-${query.dateFrom}` : ''}${query.dateTo ? `-${query.dateTo}` : ''}`,
    format,
  );

  if (format === 'csv') {
    return {
      buffer: buildCsv(columns, items),
      filename,
      contentType: 'text/csv; charset=utf-8',
    };
  }

  return {
    buffer: await buildXlsx('Audit Log', columns, items),
    filename,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}
