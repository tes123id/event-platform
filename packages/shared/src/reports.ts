import { z } from 'zod';
import { EVENT_STATUSES, REGISTRATION_STATUSES } from './constants';
import { paginationMetaSchema, paginationQuerySchema } from './schemas';

const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD.');

export const reportRangeQuerySchema = z.object({
  dateFrom: dateStringSchema.optional(),
  dateTo: dateStringSchema.optional(),
});

export type ReportRangeQuery = z.infer<typeof reportRangeQuerySchema>;

export const reportTimelineQuerySchema = z.object({
  dateFrom: dateStringSchema.optional(),
  dateTo: dateStringSchema.optional(),
  organizationId: z.string().uuid().optional(),
});

export type ReportTimelineQuery = z.infer<typeof reportTimelineQuerySchema>;

export interface ReportRange {
  dateFrom: string | null;
  dateTo: string | null;
}

export interface ReportTimelinePoint {
  date: string;
  registrations: number;
}

export interface OrganizationDashboard {
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  range: ReportRange;
  totals: {
    events: number;
    activeEvents: number;
    upcomingEvents: number;
    sessions: number;
    registrations: number;
    confirmed: number;
    uniqueAttendees: number;
    attendanceRate: number;
  };
  timeline: ReportTimelinePoint[];
  events: Array<{
    id: string;
    name: string;
    slug: string;
    status: (typeof EVENT_STATUSES)[number];
    startsAt: string;
    endsAt: string;
    timezone: string;
    registrations: number;
    confirmed: number;
    checkedIn: number;
    attendanceRate: number;
  }>;
  sessions: Array<{
    id: string;
    eventId: string;
    eventName: string;
    name: string;
    startsAt: string;
    endsAt: string;
    checkedIn: number;
    attendanceRate: number;
    timezone: string;
  }>;
}

export const eventReportOverviewQuerySchema = reportRangeQuerySchema;
export type EventReportOverviewQuery = z.infer<typeof eventReportOverviewQuerySchema>;

export interface EventReportOverview {
  event: {
    id: string;
    name: string;
    slug: string;
    status: (typeof EVENT_STATUSES)[number];
    timezone: string;
    startsAt: string;
    endsAt: string;
    locationName: string | null;
    capacity: number | null;
  };
  range: ReportRange;
  registrations: {
    total: number;
    confirmed: number;
    pending: number;
    rejected: number;
    cancelled: number;
    waitlisted: number;
  };
  attendance: {
    uniqueAttendees: number;
    attendanceRate: number;
    noShow: number;
  };
  sessions: Array<{
    id: string;
    name: string;
    startsAt: string;
    endsAt: string;
    status: string;
    checkedIn: number;
    eligible: number;
    attendanceRate: number;
  }>;
  timeline: ReportTimelinePoint[];
}

export const eventReportParticipantsQuerySchema = reportRangeQuerySchema.extend({
  status: z.enum(REGISTRATION_STATUSES).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type EventReportParticipantsQuery = z.infer<typeof eventReportParticipantsQuerySchema>;

export interface EventReportParticipantRow {
  id: string;
  registrationNumber: string;
  participantName: string;
  participantEmail: string | null;
  participantPhone: string | null;
  participantInstitution: string | null;
  status: (typeof REGISTRATION_STATUSES)[number];
  source: string;
  registeredAt: string;
  confirmedAt: string | null;
  checkedInSessions: number;
}

export interface EventReportParticipantsResult {
  event: EventReportOverview['event'];
  range: ReportRange;
  items: EventReportParticipantRow[];
  meta: z.infer<typeof paginationMetaSchema>;
}

export const eventReportAttendanceQuerySchema = reportRangeQuerySchema.extend({
  sessionId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type EventReportAttendanceQuery = z.infer<typeof eventReportAttendanceQuerySchema>;

export interface EventReportAttendanceSession {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  status: string;
  checkedIn: number;
  eligible: number;
  attendanceRate: number;
}

export interface EventReportAttendanceRow {
  registrationId: string;
  registrationNumber: string;
  participantName: string;
  participantEmail: string | null;
  sessions: Array<{
    sessionId: string;
    sessionName: string;
    checkedInAt: string | null;
    method: string | null;
  }>;
}

export interface EventReportAttendance {
  event: EventReportOverview['event'];
  range: ReportRange;
  filter: {
    sessionId: string | null;
  };
  summary: {
    eligible: number;
    checkedIn: number;
    noShow: number;
    attendanceRate: number;
  };
  sessions: EventReportAttendanceSession[];
  items: EventReportAttendanceRow[];
  meta: z.infer<typeof paginationMetaSchema>;
}

export const reportExportQuerySchema = z.object({
  format: z.enum(['csv', 'xlsx']).default('csv'),
  dateFrom: dateStringSchema.optional(),
  dateTo: dateStringSchema.optional(),
  sessionId: z.string().uuid().optional(),
  status: z.enum(REGISTRATION_STATUSES).optional(),
  search: z.string().trim().max(120).optional(),
});

export type ReportExportQuery = z.infer<typeof reportExportQuerySchema>;

export const adminDashboardQuerySchema = reportRangeQuerySchema;

export type AdminDashboardQuery = z.infer<typeof adminDashboardQuerySchema>;

export const adminReportExportQuerySchema = reportRangeQuerySchema.extend({
  format: z.enum(['csv', 'xlsx']).default('csv'),
});

export type AdminReportExportQuery = z.infer<typeof adminReportExportQuerySchema>;

export interface AdminDashboardData {
  users: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
    suspended: number;
  };
  organizations: {
    total: number;
    active: number;
    suspended: number;
    archived: number;
  };
  events: {
    total: number;
    draft: number;
    published: number;
    ongoing: number;
    completed: number;
    cancelled: number;
    archived: number;
    active: number;
  };
  registrations: {
    total: number;
    confirmed: number;
    pending: number;
    cancelled: number;
  };
  attendance: {
    total: number;
    uniqueAttendees: number;
  };
  categories: {
    total: number;
  };
  growth: Array<{
    date: string;
    users: number;
    organizations: number;
    events: number;
    registrations: number;
  }>;
  recentAudit: AuditLogEntry[];
}

export const adminAuditLogQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(160).optional(),
  action: z.string().trim().max(120).optional(),
  entityType: z.string().trim().max(80).optional(),
  organizationId: z.string().uuid().optional(),
  dateFrom: dateStringSchema.optional(),
  dateTo: dateStringSchema.optional(),
});

export type AdminAuditLogQuery = z.infer<typeof adminAuditLogQuerySchema>;

export const adminAuditLogExportQuerySchema = adminAuditLogQuerySchema
  .omit({ page: true, limit: true })
  .extend({
    format: z.enum(['csv', 'xlsx']).default('csv'),
  });

export type AdminAuditLogExportQuery = z.infer<typeof adminAuditLogExportQuerySchema>;

export interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actor: {
    id: string;
    name: string;
    email: string;
  } | null;
  organization: {
    id: string;
    name: string;
    slug: string;
  } | null;
  beforeData: Record<string, unknown> | null;
  afterData: Record<string, unknown> | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface AdminAuditLogResult {
  items: AuditLogEntry[];
  meta: z.infer<typeof paginationMetaSchema>;
}
