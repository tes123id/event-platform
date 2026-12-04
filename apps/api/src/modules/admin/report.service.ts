import type { AdminDashboardQuery } from '@event-platform/shared';
import ExcelJS from 'exceljs';
import { buildCsv, exportFilename } from '../../lib/export';
import { getAdminDashboard } from './admin.service';

interface SummaryRow {
  metric: string;
  value: string | number;
}

interface GrowthRow {
  date: string;
  users: number;
  organizations: number;
  events: number;
  registrations: number;
}

export async function buildAdminReportExport(
  query: AdminDashboardQuery,
  format: 'csv' | 'xlsx',
): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
  const dashboard = await getAdminDashboard(query);
  const summary: SummaryRow[] = [
    { metric: 'Total pengguna', value: dashboard.users.total },
    { metric: 'Pengguna pending', value: dashboard.users.pending },
    { metric: 'Pengguna approved', value: dashboard.users.approved },
    { metric: 'Total organisasi', value: dashboard.organizations.total },
    { metric: 'Organisasi aktif', value: dashboard.organizations.active },
    { metric: 'Total event', value: dashboard.events.total },
    { metric: 'Event aktif', value: dashboard.events.active },
    { metric: 'Total registrasi', value: dashboard.registrations.total },
    { metric: 'Registrasi confirmed', value: dashboard.registrations.confirmed },
    { metric: 'Total attendance valid', value: dashboard.attendance.total },
    { metric: 'Peserta unik hadir', value: dashboard.attendance.uniqueAttendees },
  ];
  const growth: GrowthRow[] = dashboard.growth;
  const filename = exportFilename(
    `admin-report${query.dateFrom ? `-${query.dateFrom}` : ''}${query.dateTo ? `-${query.dateTo}` : ''}`,
    format,
  );

  if (format === 'csv') {
    const summaryCsv = buildCsv<SummaryRow>(
      [
        { header: 'Metrik', key: 'metric', value: (row) => row.metric },
        { header: 'Nilai', key: 'value', value: (row) => row.value },
      ],
      summary,
    );
    const growthCsv = buildCsv<GrowthRow>(
      [
        { header: 'Tanggal', key: 'date', value: (row) => row.date },
        { header: 'Pengguna baru', key: 'users', value: (row) => row.users },
        { header: 'Organisasi baru', key: 'organizations', value: (row) => row.organizations },
        { header: 'Event baru', key: 'events', value: (row) => row.events },
        { header: 'Registrasi baru', key: 'registrations', value: (row) => row.registrations },
      ],
      growth,
    );

    return {
      buffer: Buffer.concat([summaryCsv, Buffer.from('\r\n\r\n', 'utf8'), growthCsv]),
      filename,
      contentType: 'text/csv; charset=utf-8',
    };
  }

  const workbook = new ExcelJS.Workbook();
  const summarySheet = workbook.addWorksheet('Ringkasan');
  summarySheet.columns = [
    { header: 'Metrik', key: 'metric', width: 32 },
    { header: 'Nilai', key: 'value', width: 20 },
  ];
  summarySheet.addRows(summary);
  summarySheet.getRow(1).font = { bold: true };

  const growthSheet = workbook.addWorksheet('Pertumbuhan');
  growthSheet.columns = [
    { header: 'Tanggal', key: 'date', width: 16 },
    { header: 'Pengguna baru', key: 'users', width: 16 },
    { header: 'Organisasi baru', key: 'organizations', width: 18 },
    { header: 'Event baru', key: 'events', width: 14 },
    { header: 'Registrasi baru', key: 'registrations', width: 18 },
  ];
  growthSheet.addRows(growth);
  growthSheet.getRow(1).font = { bold: true };

  const buffer = await workbook.xlsx.writeBuffer();

  return {
    buffer: Buffer.from(buffer),
    filename,
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}
