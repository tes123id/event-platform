import {
  eventReportAttendanceQuerySchema,
  eventReportOverviewQuerySchema,
  eventReportParticipantsQuerySchema,
  PERMISSION_KEYS,
  reportExportQuerySchema,
} from '@event-platform/shared';
import { Router } from 'express';
import { asyncHandler } from '../../middlewares/async-handler';
import { requireAuth, requireApproved } from '../../middlewares/auth';
import { requireEventAccess } from '../../middlewares/event';
import { buildCsv, buildXlsx, exportFilename, type ExportColumn } from '../../lib/export';
import {
  getEventAttendanceExportRows,
  getEventParticipantsExportRows,
  getEventReportAttendance,
  getEventReportOverview,
  getEventReportParticipants,
  type AttendanceExportRow,
} from './report.service';
import type { EventReportParticipantRow } from '@event-platform/shared';

export const eventReportRouter = Router({ mergeParams: true });

eventReportRouter.use(requireAuth, requireApproved);

const participantColumns: ExportColumn<EventReportParticipantRow>[] = [
  {
    header: 'No. Registrasi',
    key: 'registrationNumber',
    width: 22,
    value: (row) => row.registrationNumber,
  },
  { header: 'Nama', key: 'name', width: 28, value: (row) => row.participantName },
  { header: 'Email', key: 'email', width: 30, value: (row) => row.participantEmail },
  { header: 'Telepon', key: 'phone', width: 20, value: (row) => row.participantPhone },
  {
    header: 'Institusi',
    key: 'institution',
    width: 28,
    value: (row) => row.participantInstitution,
  },
  { header: 'Status', key: 'status', width: 14, value: (row) => row.status },
  { header: 'Sumber', key: 'source', width: 12, value: (row) => row.source },
  {
    header: 'Tanggal Registrasi',
    key: 'registeredAt',
    width: 24,
    value: (row) => row.registeredAt,
  },
  {
    header: 'Sesi Hadir',
    key: 'checkedInSessions',
    width: 12,
    value: (row) => row.checkedInSessions,
  },
];

const attendanceColumns: ExportColumn<AttendanceExportRow>[] = [
  {
    header: 'No. Registrasi',
    key: 'registrationNumber',
    width: 22,
    value: (row) => row.registrationNumber,
  },
  { header: 'Nama', key: 'name', width: 28, value: (row) => row.participantName },
  { header: 'Email', key: 'email', width: 30, value: (row) => row.participantEmail },
  { header: 'Sesi', key: 'session', width: 26, value: (row) => row.sessionName },
  { header: 'Status', key: 'status', width: 14, value: (row) => row.status },
  { header: 'Waktu Check-in', key: 'checkedInAt', width: 24, value: (row) => row.checkedInAt },
  { header: 'Metode', key: 'method', width: 12, value: (row) => row.method },
  { header: 'Operator', key: 'operator', width: 24, value: (row) => row.operatorName },
];

eventReportRouter.get(
  '/overview',
  requireEventAccess(PERMISSION_KEYS.REPORT_VIEW),
  asyncHandler(async (req, res) => {
    const query = eventReportOverviewQuerySchema.parse(req.query);
    res.json({
      success: true,
      data: await getEventReportOverview(req.eventAccess!, query),
    });
  }),
);

eventReportRouter.get(
  '/attendance',
  requireEventAccess(PERMISSION_KEYS.REPORT_VIEW),
  asyncHandler(async (req, res) => {
    const query = eventReportAttendanceQuerySchema.parse(req.query);
    res.json({
      success: true,
      data: await getEventReportAttendance(req.eventAccess!, query),
    });
  }),
);

eventReportRouter.get(
  '/attendance/export',
  requireEventAccess(PERMISSION_KEYS.REPORT_EXPORT),
  asyncHandler(async (req, res) => {
    const query = reportExportQuerySchema.parse(req.query);
    const rows = await getEventAttendanceExportRows(req.eventAccess!, query);
    const buffer =
      query.format === 'xlsx'
        ? await buildXlsx('Kehadiran', attendanceColumns, rows)
        : buildCsv(attendanceColumns, rows);

    res.setHeader(
      'Content-Type',
      query.format === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'text/csv; charset=utf-8',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${exportFilename(`${req.eventAccess!.event.slug}-attendance`, query.format)}"`,
    );
    res.send(buffer);
  }),
);

eventReportRouter.get(
  '/participants',
  requireEventAccess(PERMISSION_KEYS.REPORT_VIEW),
  asyncHandler(async (req, res) => {
    const query = eventReportParticipantsQuerySchema.parse(req.query);
    res.json({
      success: true,
      data: await getEventReportParticipants(req.eventAccess!, query),
    });
  }),
);

eventReportRouter.get(
  '/participants/export',
  requireEventAccess(PERMISSION_KEYS.REPORT_EXPORT),
  asyncHandler(async (req, res) => {
    const query = reportExportQuerySchema.parse(req.query);
    const rows = await getEventParticipantsExportRows(req.eventAccess!, query);
    const buffer =
      query.format === 'xlsx'
        ? await buildXlsx('Peserta', participantColumns, rows)
        : buildCsv(participantColumns, rows);

    res.setHeader(
      'Content-Type',
      query.format === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'text/csv; charset=utf-8',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${exportFilename(`${req.eventAccess!.event.slug}-participants`, query.format)}"`,
    );
    res.send(buffer);
  }),
);
