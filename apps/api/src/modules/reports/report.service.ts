import type {
  EventReportAttendance,
  EventReportAttendanceQuery,
  EventReportAttendanceSession,
  EventReportOverview,
  EventReportParticipantRow,
  EventReportParticipantsQuery,
  EventReportParticipantsResult,
  OrganizationDashboard,
  ReportRange,
  ReportExportQuery,
} from '@event-platform/shared';
import { ROLE_KEYS } from '@event-platform/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { db } from '../../db/client';
import {
  attendances,
  eventSessions,
  eventStaff,
  events,
  participants,
  registrations,
  users,
} from '../../db/schema';
import { NotFoundError } from '../../lib/app-error';
import type { OrganizationAccess } from '../organizations/organization.service';
import type { EventAccess } from '../events/event.service';
import {
  eventDateBucket,
  eventTimeRangeConditions,
  parseReportRange,
  percentage,
  toNumber,
} from './report.utils';

type EventRow = typeof events.$inferSelect;
type SessionRow = typeof eventSessions.$inferSelect;

function toReportEvent(event: EventRow): EventReportOverview['event'] {
  return {
    id: event.id,
    name: event.name,
    slug: event.slug,
    status: event.status,
    timezone: event.timezone,
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt.toISOString(),
    locationName: event.locationName,
    capacity: event.capacity,
  };
}

function reportRange(query: { dateFrom?: string; dateTo?: string }): ReportRange {
  return {
    dateFrom: query.dateFrom ?? null,
    dateTo: query.dateTo ?? null,
  };
}

function registrationDateConditions(event: EventRow, range: ReportRange) {
  return eventTimeRangeConditions(registrations.registeredAt, event.timezone, range);
}

export async function getEventReportOverview(
  access: EventAccess,
  query: { dateFrom?: string; dateTo?: string },
): Promise<EventReportOverview> {
  const range = reportRange(query);
  const dateConditions = registrationDateConditions(access.event, range);
  const baseConditions = [eq(registrations.eventId, access.event.id), ...dateConditions];

  const [statusRows, timelineRows, attendanceRows, sessionRows, sessionAttendanceRows] =
    await Promise.all([
      db
        .select({ status: registrations.status, count: count() })
        .from(registrations)
        .where(and(...baseConditions))
        .groupBy(registrations.status),
      db
        .select({
          date: eventDateBucket(registrations.registeredAt, access.event.timezone),
          registrations: count(),
        })
        .from(registrations)
        .where(and(...baseConditions))
        .groupBy(sql`1`)
        .orderBy(sql`1`),
      db
        .select({ count: sql<number>`count(distinct ${attendances.registrationId})` })
        .from(attendances)
        .innerJoin(registrations, eq(attendances.registrationId, registrations.id))
        .where(and(...baseConditions, isNull(attendances.revokedAt))),
      db
        .select()
        .from(eventSessions)
        .where(
          and(eq(eventSessions.eventId, access.event.id), ne(eventSessions.status, 'archived')),
        )
        .orderBy(asc(eventSessions.startsAt)),
      db
        .select({
          sessionId: attendances.sessionId,
          checkedIn: sql<number>`count(distinct ${attendances.registrationId})`,
        })
        .from(attendances)
        .innerJoin(registrations, eq(attendances.registrationId, registrations.id))
        .where(and(...baseConditions, isNull(attendances.revokedAt)))
        .groupBy(attendances.sessionId),
    ]);

  const byStatus: Record<string, number> = {};
  for (const row of statusRows) {
    byStatus[row.status] = toNumber(row.count);
  }

  const confirmed = byStatus.confirmed ?? 0;
  const uniqueAttendees = toNumber(attendanceRows[0]?.count);
  const checkedInBySession = new Map(
    sessionAttendanceRows.map((row) => [row.sessionId, toNumber(row.checkedIn)]),
  );
  const total = Object.values(byStatus).reduce((sum, value) => sum + value, 0);

  return {
    event: toReportEvent(access.event),
    range,
    registrations: {
      total,
      confirmed,
      pending: byStatus.pending ?? 0,
      rejected: byStatus.rejected ?? 0,
      cancelled: byStatus.cancelled ?? 0,
      waitlisted: byStatus.waitlisted ?? 0,
    },
    attendance: {
      uniqueAttendees,
      attendanceRate: percentage(uniqueAttendees, confirmed),
      noShow: Math.max(confirmed - uniqueAttendees, 0),
    },
    sessions: sessionRows.map((session) => {
      const checkedIn = checkedInBySession.get(session.id) ?? 0;
      return {
        id: session.id,
        name: session.name,
        startsAt: session.startsAt.toISOString(),
        endsAt: session.endsAt.toISOString(),
        status: session.status,
        checkedIn,
        eligible: confirmed,
        attendanceRate: percentage(checkedIn, confirmed),
      };
    }),
    timeline: timelineRows.map((row) => ({
      date: row.date,
      registrations: toNumber(row.registrations),
    })),
  };
}

async function fetchEventParticipants(
  access: EventAccess,
  query: EventReportParticipantsQuery,
  all: boolean,
): Promise<{ rows: EventReportParticipantRow[]; total: number }> {
  const range = reportRange(query);
  const conditions = [
    eq(registrations.eventId, access.event.id),
    ...registrationDateConditions(access.event, range),
  ];

  if (query.status) {
    conditions.push(eq(registrations.status, query.status));
  }

  if (query.search) {
    const pattern = `%${query.search}%`;
    conditions.push(
      or(
        ilike(participants.name, pattern),
        sql`${participants.email}::text ILIKE ${pattern}`,
        ilike(registrations.registrationNumber, pattern),
      )!,
    );
  }

  const where = and(...conditions);
  const baseQuery = db
    .select({ registration: registrations, participant: participants })
    .from(registrations)
    .innerJoin(participants, eq(registrations.participantId, participants.id))
    .where(where)
    .orderBy(desc(registrations.registeredAt));

  const [registrationRows, totalRows] = await Promise.all([
    all ? baseQuery : baseQuery.limit(query.limit).offset((query.page - 1) * query.limit),
    db
      .select({ count: count() })
      .from(registrations)
      .innerJoin(participants, eq(registrations.participantId, participants.id))
      .where(where),
  ]);

  const registrationIds = registrationRows.map((row) => row.registration.id);
  const attendanceRows =
    registrationIds.length > 0
      ? await db
          .select({
            registrationId: attendances.registrationId,
            count: count(),
          })
          .from(attendances)
          .where(
            and(
              inArray(attendances.registrationId, registrationIds),
              isNull(attendances.revokedAt),
            ),
          )
          .groupBy(attendances.registrationId)
      : [];
  const attendanceByRegistration = new Map(
    attendanceRows.map((row) => [row.registrationId, toNumber(row.count)]),
  );

  return {
    total: toNumber(totalRows[0]?.count),
    rows: registrationRows.map((row) => ({
      id: row.registration.id,
      registrationNumber: row.registration.registrationNumber,
      participantName: row.participant.name,
      participantEmail: row.participant.email,
      participantPhone: row.participant.phone,
      participantInstitution: row.participant.institution,
      status: row.registration.status,
      source: row.registration.source,
      registeredAt: row.registration.registeredAt.toISOString(),
      confirmedAt: row.registration.confirmedAt?.toISOString() ?? null,
      checkedInSessions: attendanceByRegistration.get(row.registration.id) ?? 0,
    })),
  };
}

export async function getEventReportParticipants(
  access: EventAccess,
  query: EventReportParticipantsQuery,
): Promise<EventReportParticipantsResult> {
  const { rows, total } = await fetchEventParticipants(access, query, false);

  return {
    event: toReportEvent(access.event),
    range: reportRange(query),
    items: rows,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getEventParticipantsExportRows(
  access: EventAccess,
  query: ReportExportQuery,
): Promise<EventReportParticipantRow[]> {
  const { rows } = await fetchEventParticipants(
    access,
    {
      dateFrom: query.dateFrom,
      dateTo: query.dateTo,
      status: query.status,
      search: query.search,
      page: 1,
      limit: 100,
    },
    true,
  );

  return rows;
}

async function getReportSessions(access: EventAccess, sessionId?: string): Promise<SessionRow[]> {
  if (sessionId) {
    const rows = await db
      .select()
      .from(eventSessions)
      .where(and(eq(eventSessions.id, sessionId), eq(eventSessions.eventId, access.event.id)))
      .limit(1);
    const session = rows[0];

    if (!session) {
      throw new NotFoundError('Sesi tidak ditemukan pada event ini.');
    }

    return [session];
  }

  return db
    .select()
    .from(eventSessions)
    .where(and(eq(eventSessions.eventId, access.event.id), ne(eventSessions.status, 'archived')))
    .orderBy(asc(eventSessions.startsAt));
}

async function fetchAttendanceMatrixRows(input: {
  event: EventRow;
  sessionIds: string[];
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  page: number;
  limit: number;
  all: boolean;
}) {
  const range = reportRange(input);
  const conditions = [
    eq(registrations.eventId, input.event.id),
    eq(registrations.status, 'confirmed'),
    ...registrationDateConditions(input.event, range),
  ];

  if (input.search) {
    const pattern = `%${input.search}%`;
    conditions.push(
      or(
        ilike(participants.name, pattern),
        sql`${participants.email}::text ILIKE ${pattern}`,
        ilike(registrations.registrationNumber, pattern),
      )!,
    );
  }

  const where = and(...conditions);
  const baseQuery = db
    .select({ registration: registrations, participant: participants })
    .from(registrations)
    .innerJoin(participants, eq(registrations.participantId, participants.id))
    .where(where)
    .orderBy(asc(participants.name));

  const [registrationRows, totalRows] = await Promise.all([
    input.all ? baseQuery : baseQuery.limit(input.limit).offset((input.page - 1) * input.limit),
    db
      .select({ count: count() })
      .from(registrations)
      .innerJoin(participants, eq(registrations.participantId, participants.id))
      .where(where),
  ]);

  const registrationIds = registrationRows.map((row) => row.registration.id);
  const attendanceRows =
    registrationIds.length > 0 && input.sessionIds.length > 0
      ? await db
          .select({
            registrationId: attendances.registrationId,
            sessionId: attendances.sessionId,
            checkedInAt: attendances.checkedInAt,
            method: attendances.method,
          })
          .from(attendances)
          .where(
            and(
              inArray(attendances.registrationId, registrationIds),
              inArray(attendances.sessionId, input.sessionIds),
              isNull(attendances.revokedAt),
            ),
          )
      : [];

  const attendanceKey = (registrationId: string, sessionId: string) =>
    `${registrationId}:${sessionId}`;
  const attendanceMap = new Map(
    attendanceRows.map((row) => [
      attendanceKey(row.registrationId, row.sessionId),
      { checkedInAt: row.checkedInAt.toISOString(), method: row.method },
    ]),
  );

  return {
    total: toNumber(totalRows[0]?.count),
    rows: registrationRows.map((row) => ({
      registrationId: row.registration.id,
      registrationNumber: row.registration.registrationNumber,
      participantName: row.participant.name,
      participantEmail: row.participant.email,
      sessions: input.sessionIds.map((sessionId) => {
        const entry = attendanceMap.get(attendanceKey(row.registration.id, sessionId));
        return {
          sessionId,
          sessionName: '',
          checkedInAt: entry?.checkedInAt ?? null,
          method: entry?.method ?? null,
        };
      }),
    })),
  };
}

async function getAttendanceSummary(input: {
  access: EventAccess;
  sessions: SessionRow[];
  dateFrom?: string;
  dateTo?: string;
}): Promise<{
  eligible: number;
  checkedIn: number;
  noShow: number;
  attendanceRate: number;
  sessions: EventReportAttendanceSession[];
}> {
  const range = reportRange(input);
  const baseConditions = [
    eq(registrations.eventId, input.access.event.id),
    eq(registrations.status, 'confirmed'),
    ...registrationDateConditions(input.access.event, range),
  ];
  const sessionIds = input.sessions.map((session) => session.id);

  const [eligibleRows, attendanceRows, sessionCountRows] = await Promise.all([
    db
      .select({ count: count() })
      .from(registrations)
      .where(and(...baseConditions)),
    db
      .select({ count: sql<number>`count(distinct ${attendances.registrationId})` })
      .from(attendances)
      .innerJoin(registrations, eq(attendances.registrationId, registrations.id))
      .where(
        and(
          ...baseConditions,
          isNull(attendances.revokedAt),
          sessionIds.length > 0 ? inArray(attendances.sessionId, sessionIds) : sql`false`,
        ),
      ),
    sessionIds.length > 0
      ? db
          .select({
            sessionId: attendances.sessionId,
            checkedIn: sql<number>`count(distinct ${attendances.registrationId})`,
          })
          .from(attendances)
          .innerJoin(registrations, eq(attendances.registrationId, registrations.id))
          .where(
            and(
              ...baseConditions,
              isNull(attendances.revokedAt),
              inArray(attendances.sessionId, sessionIds),
            ),
          )
          .groupBy(attendances.sessionId)
      : [],
  ]);

  const eligible = toNumber(eligibleRows[0]?.count);
  const checkedIn = toNumber(attendanceRows[0]?.count);
  const checkedInBySession = new Map(
    sessionCountRows.map((row) => [row.sessionId, toNumber(row.checkedIn)]),
  );

  return {
    eligible,
    checkedIn,
    noShow: Math.max(eligible - checkedIn, 0),
    attendanceRate: percentage(checkedIn, eligible),
    sessions: input.sessions.map((session) => {
      const sessionCheckedIn = checkedInBySession.get(session.id) ?? 0;
      return {
        id: session.id,
        name: session.name,
        startsAt: session.startsAt.toISOString(),
        endsAt: session.endsAt.toISOString(),
        status: session.status,
        checkedIn: sessionCheckedIn,
        eligible,
        attendanceRate: percentage(sessionCheckedIn, eligible),
      };
    }),
  };
}

export async function getEventReportAttendance(
  access: EventAccess,
  query: EventReportAttendanceQuery,
): Promise<EventReportAttendance> {
  const sessions = await getReportSessions(access, query.sessionId);
  const [summary, matrix] = await Promise.all([
    getAttendanceSummary({
      access,
      sessions,
      dateFrom: query.dateFrom,
      dateTo: query.dateTo,
    }),
    fetchAttendanceMatrixRows({
      event: access.event,
      sessionIds: sessions.map((session) => session.id),
      dateFrom: query.dateFrom,
      dateTo: query.dateTo,
      search: query.search,
      page: query.page,
      limit: query.limit,
      all: false,
    }),
  ]);
  const sessionNameById = new Map(sessions.map((session) => [session.id, session.name]));

  return {
    event: toReportEvent(access.event),
    range: reportRange(query),
    filter: { sessionId: query.sessionId ?? null },
    summary: {
      eligible: summary.eligible,
      checkedIn: summary.checkedIn,
      noShow: summary.noShow,
      attendanceRate: summary.attendanceRate,
    },
    sessions: summary.sessions,
    items: matrix.rows.map((row) => ({
      ...row,
      sessions: row.sessions.map((entry) => ({
        ...entry,
        sessionName: sessionNameById.get(entry.sessionId) ?? '',
      })),
    })),
    meta: {
      page: query.page,
      limit: query.limit,
      total: matrix.total,
      totalPages: Math.ceil(matrix.total / query.limit),
    },
  };
}

export interface AttendanceExportRow {
  registrationNumber: string;
  participantName: string;
  participantEmail: string | null;
  sessionName: string;
  status: 'Hadir' | 'Tidak hadir';
  checkedInAt: string | null;
  method: string | null;
  operatorName: string | null;
}

export async function getEventAttendanceExportRows(
  access: EventAccess,
  query: ReportExportQuery,
): Promise<AttendanceExportRow[]> {
  const sessions = await getReportSessions(access, query.sessionId);
  const sessionIds = sessions.map((session) => session.id);
  const matrix = await fetchAttendanceMatrixRows({
    event: access.event,
    sessionIds,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    search: query.search,
    page: 1,
    limit: 100,
    all: true,
  });
  const operatorRows =
    sessionIds.length > 0
      ? await db
          .select({
            registrationId: attendances.registrationId,
            sessionId: attendances.sessionId,
            operatorName: users.name,
          })
          .from(attendances)
          .leftJoin(users, eq(attendances.checkedInBy, users.id))
          .where(and(inArray(attendances.sessionId, sessionIds), isNull(attendances.revokedAt)))
      : [];
  const operatorMap = new Map(
    operatorRows.map((row) => [`${row.registrationId}:${row.sessionId}`, row.operatorName]),
  );
  const sessionNameById = new Map(sessions.map((session) => [session.id, session.name]));
  const rows: AttendanceExportRow[] = [];

  for (const row of matrix.rows) {
    for (const session of row.sessions) {
      rows.push({
        registrationNumber: row.registrationNumber,
        participantName: row.participantName,
        participantEmail: row.participantEmail,
        sessionName: sessionNameById.get(session.sessionId) ?? session.sessionId,
        status: session.checkedInAt ? 'Hadir' : 'Tidak hadir',
        checkedInAt: session.checkedInAt,
        method: session.method,
        operatorName: operatorMap.get(`${row.registrationId}:${session.sessionId}`) ?? null,
      });
    }
  }

  return rows;
}

function emptyOrganizationDashboard(
  access: OrganizationAccess,
  range: ReportRange,
): OrganizationDashboard {
  return {
    organization: access.organization,
    range,
    totals: {
      events: 0,
      activeEvents: 0,
      upcomingEvents: 0,
      sessions: 0,
      registrations: 0,
      confirmed: 0,
      uniqueAttendees: 0,
      attendanceRate: 0,
    },
    timeline: [],
    events: [],
    sessions: [],
  };
}

export async function getOrganizationDashboard(
  access: OrganizationAccess,
  query: { dateFrom?: string; dateTo?: string },
  userId: string,
): Promise<OrganizationDashboard> {
  const range = reportRange(query);
  const parsed = parseReportRange(query);
  const isManager =
    access.membership.roleKey === ROLE_KEYS.ORG_OWNER ||
    access.membership.roleKey === ROLE_KEYS.ORG_MANAGER;

  let scopedEventIds: string[] | null = null;

  if (!isManager) {
    const staffRows = await db
      .select({ eventId: eventStaff.eventId })
      .from(eventStaff)
      .innerJoin(events, eq(eventStaff.eventId, events.id))
      .where(and(eq(eventStaff.userId, userId), eq(events.organizationId, access.organization.id)));
    scopedEventIds = [...new Set(staffRows.map((row) => row.eventId))];

    if (scopedEventIds.length === 0) {
      return emptyOrganizationDashboard(access, range);
    }
  }

  const eventConditions = [eq(events.organizationId, access.organization.id)];
  if (scopedEventIds) {
    eventConditions.push(inArray(events.id, scopedEventIds));
  }
  if (range.dateFrom) {
    eventConditions.push(
      sql`${events.startsAt} >= (${range.dateFrom}::date AT TIME ZONE ${events.timezone})`,
    );
  }
  if (range.dateTo) {
    eventConditions.push(
      sql`${events.startsAt} < ((${range.dateTo}::date + interval '1 day') AT TIME ZONE ${events.timezone})`,
    );
  }

  const eventRows = await db
    .select()
    .from(events)
    .where(and(...eventConditions))
    .orderBy(asc(events.startsAt));

  if (eventRows.length === 0) {
    return emptyOrganizationDashboard(access, range);
  }

  const eventIds = eventRows.map((event) => event.id);
  const now = new Date();
  const activeEvents = eventRows.filter(
    (event) => event.status === 'published' || event.status === 'ongoing',
  );
  const upcomingEvents = activeEvents.filter((event) => event.startsAt >= now);
  const timelineParsed =
    parsed.start && parsed.endExclusive
      ? parsed
      : parseReportRange({
          dateFrom: new Date(now.getTime() - 29 * 86_400_000).toISOString().slice(0, 10),
          dateTo: now.toISOString().slice(0, 10),
        });

  const timelineConditions = [
    inArray(registrations.eventId, eventIds),
    ...(timelineParsed.start ? [gte(registrations.registeredAt, timelineParsed.start)] : []),
    ...(timelineParsed.endExclusive
      ? [lt(registrations.registeredAt, timelineParsed.endExclusive)]
      : []),
  ];

  const [
    registrationStatusRows,
    attendanceRows,
    sessionCountRows,
    timelineRows,
    eventRegistrationRows,
    eventAttendanceRows,
    sessionRows,
  ] = await Promise.all([
    db
      .select({ status: registrations.status, count: count() })
      .from(registrations)
      .where(inArray(registrations.eventId, eventIds))
      .groupBy(registrations.status),
    db
      .select({ count: sql<number>`count(distinct ${attendances.registrationId})` })
      .from(attendances)
      .innerJoin(eventSessions, eq(attendances.sessionId, eventSessions.id))
      .where(and(inArray(eventSessions.eventId, eventIds), isNull(attendances.revokedAt))),
    db
      .select({ count: count() })
      .from(eventSessions)
      .where(inArray(eventSessions.eventId, eventIds)),
    db
      .select({
        date: sql<string>`to_char(${registrations.registeredAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
        registrations: count(),
      })
      .from(registrations)
      .where(and(...timelineConditions))
      .groupBy(sql`to_char(${registrations.registeredAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`)
      .orderBy(sql`to_char(${registrations.registeredAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`),
    db
      .select({
        eventId: registrations.eventId,
        status: registrations.status,
        count: count(),
      })
      .from(registrations)
      .where(inArray(registrations.eventId, eventIds))
      .groupBy(registrations.eventId, registrations.status),
    db
      .select({
        eventId: eventSessions.eventId,
        count: sql<number>`count(distinct ${attendances.registrationId})`,
      })
      .from(attendances)
      .innerJoin(eventSessions, eq(attendances.sessionId, eventSessions.id))
      .where(and(inArray(eventSessions.eventId, eventIds), isNull(attendances.revokedAt)))
      .groupBy(eventSessions.eventId),
    db
      .select()
      .from(eventSessions)
      .where(inArray(eventSessions.eventId, eventIds))
      .orderBy(desc(eventSessions.startsAt))
      .limit(10),
  ]);

  const statusByEvent = new Map<string, Record<string, number>>();
  for (const row of eventRegistrationRows) {
    const statuses = statusByEvent.get(row.eventId) ?? {};
    statuses[row.status] = toNumber(row.count);
    statusByEvent.set(row.eventId, statuses);
  }
  const attendanceByEvent = new Map(
    eventAttendanceRows.map((row) => [row.eventId, toNumber(row.count)]),
  );
  const statusTotals: Record<string, number> = {};
  for (const row of registrationStatusRows) {
    statusTotals[row.status] = toNumber(row.count);
  }
  const confirmed = statusTotals.confirmed ?? 0;
  const uniqueAttendees = toNumber(attendanceRows[0]?.count);
  const sessionIds = sessionRows.map((session) => session.id);
  const sessionAttendanceRows =
    sessionIds.length > 0
      ? await db
          .select({
            sessionId: attendances.sessionId,
            count: sql<number>`count(distinct ${attendances.registrationId})`,
          })
          .from(attendances)
          .where(and(inArray(attendances.sessionId, sessionIds), isNull(attendances.revokedAt)))
          .groupBy(attendances.sessionId)
      : [];
  const checkedInBySession = new Map(
    sessionAttendanceRows.map((row) => [row.sessionId, toNumber(row.count)]),
  );
  const eventNameById = new Map(eventRows.map((event) => [event.id, event.name]));
  const eventTimezoneById = new Map(eventRows.map((event) => [event.id, event.timezone]));

  return {
    organization: access.organization,
    range,
    totals: {
      events: eventRows.length,
      activeEvents: activeEvents.length,
      upcomingEvents: upcomingEvents.length,
      sessions: toNumber(sessionCountRows[0]?.count),
      registrations: Object.values(statusTotals).reduce((sum, value) => sum + value, 0),
      confirmed,
      uniqueAttendees,
      attendanceRate: percentage(uniqueAttendees, confirmed),
    },
    timeline: timelineRows.map((row) => ({
      date: row.date,
      registrations: toNumber(row.registrations),
    })),
    events: eventRows.map((event) => {
      const statuses = statusByEvent.get(event.id) ?? {};
      const eventConfirmed = statuses.confirmed ?? 0;
      const eventCheckedIn = attendanceByEvent.get(event.id) ?? 0;
      return {
        id: event.id,
        name: event.name,
        slug: event.slug,
        status: event.status,
        startsAt: event.startsAt.toISOString(),
        endsAt: event.endsAt.toISOString(),
        timezone: event.timezone,
        registrations: Object.values(statuses).reduce((sum, value) => sum + value, 0),
        confirmed: eventConfirmed,
        checkedIn: eventCheckedIn,
        attendanceRate: percentage(eventCheckedIn, eventConfirmed),
      };
    }),
    sessions: sessionRows.map((session) => ({
      id: session.id,
      eventId: session.eventId,
      eventName: eventNameById.get(session.eventId) ?? '',
      name: session.name,
      startsAt: session.startsAt.toISOString(),
      endsAt: session.endsAt.toISOString(),
      checkedIn: checkedInBySession.get(session.id) ?? 0,
      attendanceRate: percentage(checkedInBySession.get(session.id) ?? 0, confirmed),
      timezone: eventTimezoneById.get(session.eventId) ?? 'Asia/Jakarta',
    })),
  };
}
