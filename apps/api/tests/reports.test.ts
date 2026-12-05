import ExcelJS from 'exceljs';
import { eq, inArray } from 'drizzle-orm';
import type { IncomingMessage } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { db, pool } from '../src/db/client';
import {
  attendanceLogs,
  attendances,
  auditLogs,
  eventSessions,
  eventStaff,
  events,
  organizationMembers,
  organizations,
  participants,
  registrations,
  users,
} from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const ownerEmail = `rpt-owner-${suffix}@example.com`;
const outsiderEmail = `rpt-outsider-${suffix}@example.com`;
const adminEmail = `rpt-admin-${suffix}@example.com`;
const staffEmail = `rpt-staff-${suffix}@example.com`;
const ownerAgent = request.agent(app);
const outsiderAgent = request.agent(app);
const adminAgent = request.agent(app);
const staffAgent = request.agent(app);

let organizationId: string | undefined;
let eventId: string | undefined;
let sessionOneId: string | undefined;
let sessionTwoId: string | undefined;
let ownerId: string | undefined;
let outsiderId: string | undefined;
let adminId: string | undefined;
let staffId: string | undefined;
let participantOneId: string | undefined;
let participantTwoId: string | undefined;
let participantThreeId: string | undefined;
let registrationOneId: string | undefined;
let registrationTwoId: string | undefined;

const now = new Date();

function wibDate(value: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value);
}

const todayWib = wibDate(now);

function binaryParser(
  response: IncomingMessage,
  callback: (error: Error | null, body: Buffer) => void,
) {
  const chunks: Buffer[] = [];
  response.on('data', (chunk: Buffer) => chunks.push(chunk));
  response.on('end', () => callback(null, Buffer.concat(chunks)));
}

async function login(agent: typeof ownerAgent, email: string) {
  const response = await agent.post('/api/v1/auth/login').send({ email, password });
  expect(response.status).toBe(200);
}

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const createdUsers = await db
    .insert(users)
    .values([
      {
        name: 'RPT Owner',
        email: ownerEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
        canCreateOrganization: true,
      },
      {
        name: 'RPT Outsider',
        email: outsiderEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
      },
      {
        name: 'RPT Admin',
        email: adminEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
        isSuperAdmin: true,
      },
      {
        name: 'RPT Staff',
        email: staffEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
      },
    ])
    .returning({ id: users.id, email: users.email });

  ownerId = createdUsers.find((row) => row.email === ownerEmail)?.id;
  outsiderId = createdUsers.find((row) => row.email === outsiderEmail)?.id;
  adminId = createdUsers.find((row) => row.email === adminEmail)?.id;
  staffId = createdUsers.find((row) => row.email === staffEmail)?.id;
  expect(ownerId).toBeTruthy();
  expect(outsiderId).toBeTruthy();
  expect(adminId).toBeTruthy();
  expect(staffId).toBeTruthy();

  await login(ownerAgent, ownerEmail);
  await login(outsiderAgent, outsiderEmail);
  await login(adminAgent, adminEmail);
  await login(staffAgent, staffEmail);

  const organization = await ownerAgent.post('/api/v1/organizations').send({
    name: 'RPT Report Organization',
  });
  expect(organization.status).toBe(201);
  organizationId = organization.body.data.organization.id;

  await db.insert(organizationMembers).values({
    organizationId: organizationId!,
    userId: staffId!,
    roleKey: 'event_staff',
    status: 'active',
  });

  const event = await ownerAgent.post(`/api/v1/organizations/${organizationId}/events`).send({
    name: 'RPT Report Event',
    locationType: 'physical',
    locationName: 'Aula RPT',
    timezone: 'Asia/Jakarta',
    startsAt: new Date(now.getTime() - 86_400_000).toISOString(),
    endsAt: new Date(now.getTime() + 30 * 86_400_000).toISOString(),
    capacity: 100,
    registrationType: 'closed',
    registrationApprovalMode: 'manual_approval',
    visibility: 'private',
  });
  expect(event.status).toBe(201);
  eventId = event.body.data.event.id;

  const sessionOne = await ownerAgent.post(`/api/v1/events/${eventId}/sessions`).send({
    name: 'Sesi Registrasi',
    startsAt: new Date(now.getTime() - 4 * 3600_000).toISOString(),
    endsAt: new Date(now.getTime() + 8 * 3600_000).toISOString(),
  });
  expect(sessionOne.status).toBe(201);
  sessionOneId = sessionOne.body.data.session.id;

  const sessionTwo = await ownerAgent.post(`/api/v1/events/${eventId}/sessions`).send({
    name: 'Sesi Workshop',
    startsAt: new Date(now.getTime() - 3 * 3600_000).toISOString(),
    endsAt: new Date(now.getTime() + 8 * 3600_000).toISOString(),
  });
  expect(sessionTwo.status).toBe(201);
  sessionTwoId = sessionTwo.body.data.session.id;

  const publish = await ownerAgent.post(`/api/v1/events/${eventId}/publish`);
  expect(publish.status).toBe(200);

  await db.insert(eventStaff).values({
    eventId: eventId!,
    userId: staffId!,
    roleKey: 'event_staff',
    allSessions: true,
  });

  const participantRows = await db
    .insert(participants)
    .values([
      {
        organizationId: organizationId!,
        name: 'Peserta Satu',
        email: `satu-${suffix}@example.com`,
        phone: '081111111111',
        institution: 'Institusi Satu',
        createdBy: ownerId!,
      },
      {
        organizationId: organizationId!,
        name: 'Peserta Dua',
        email: `dua-${suffix}@example.com`,
        phone: '082222222222',
        institution: 'Institusi Dua',
        createdBy: ownerId!,
      },
      {
        organizationId: organizationId!,
        name: 'Peserta Tiga',
        email: `tiga-${suffix}@example.com`,
        phone: '083333333333',
        institution: 'Institusi Tiga',
        createdBy: ownerId!,
      },
    ])
    .returning({ id: participants.id });

  participantOneId = participantRows[0]?.id;
  participantTwoId = participantRows[1]?.id;
  participantThreeId = participantRows[2]?.id;

  const registrationRows = await db
    .insert(registrations)
    .values([
      {
        eventId: eventId!,
        participantId: participantOneId!,
        registrationNumber: `RPT-${suffix}-001`,
        source: 'manual',
        status: 'confirmed',
        registeredAt: new Date(now.getTime() - 86_400_000),
        confirmedAt: now,
        confirmedBy: ownerId!,
        createdBy: ownerId!,
      },
      {
        eventId: eventId!,
        participantId: participantTwoId!,
        registrationNumber: `RPT-${suffix}-002`,
        source: 'open',
        status: 'confirmed',
        registeredAt: new Date(now.getTime() - 86_400_000 + 60_000),
        confirmedAt: now,
        confirmedBy: ownerId!,
        createdBy: ownerId!,
      },
      {
        eventId: eventId!,
        participantId: participantThreeId!,
        registrationNumber: `RPT-${suffix}-003`,
        source: 'open',
        status: 'pending',
        registeredAt: new Date(now.getTime() - 60_000),
        createdBy: ownerId!,
      },
    ])
    .returning({ id: registrations.id });

  registrationOneId = registrationRows[0]?.id;
  registrationTwoId = registrationRows[1]?.id;

  await db.insert(attendances).values([
    {
      sessionId: sessionOneId!,
      registrationId: registrationOneId!,
      checkedInAt: new Date(now.getTime() - 90 * 60_000),
      checkedInBy: ownerId!,
      method: 'qr',
    },
    {
      sessionId: sessionOneId!,
      registrationId: registrationTwoId!,
      checkedInAt: new Date(now.getTime() - 80 * 60_000),
      checkedInBy: ownerId!,
      method: 'manual',
    },
    {
      sessionId: sessionTwoId!,
      registrationId: registrationTwoId!,
      checkedInAt: new Date(now.getTime() - 70 * 60_000),
      checkedInBy: ownerId!,
      method: 'qr',
    },
  ]);
});

afterAll(async () => {
  if (organizationId) {
    const eventRows = await db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.organizationId, organizationId));
    const eventIds = eventRows.map((row) => row.id);

    if (eventIds.length > 0) {
      const sessionRows = await db
        .select({ id: eventSessions.id })
        .from(eventSessions)
        .where(inArray(eventSessions.eventId, eventIds));
      const sessionIds = sessionRows.map((row) => row.id);

      if (sessionIds.length > 0) {
        const attendanceRows = await db
          .select({ id: attendances.id })
          .from(attendances)
          .where(inArray(attendances.sessionId, sessionIds));
        const attendanceIds = attendanceRows.map((row) => row.id);

        if (attendanceIds.length > 0) {
          await db
            .delete(attendanceLogs)
            .where(inArray(attendanceLogs.attendanceId, attendanceIds));
          await db.delete(attendances).where(inArray(attendances.id, attendanceIds));
        }
      }
    }

    await db.delete(auditLogs).where(eq(auditLogs.organizationId, organizationId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
  }

  for (const id of [ownerId, outsiderId, adminId, staffId]) {
    if (id) {
      await db.delete(users).where(eq(users.id, id));
    }
  }

  await pool.end();
});

describe('organization dashboard and event reports', () => {
  it('returns organization dashboard metrics scoped to the tenant', async () => {
    const response = await ownerAgent.get(
      `/api/v1/organizations/${organizationId}/reports/dashboard`,
    );

    expect(response.status).toBe(200);
    expect(response.body.data.totals).toMatchObject({
      events: 1,
      activeEvents: 1,
      sessions: 2,
      registrations: 3,
      confirmed: 2,
      uniqueAttendees: 2,
      attendanceRate: 100,
    });
    expect(response.body.data.events).toHaveLength(1);
    expect(response.body.data.events[0]).toMatchObject({
      id: eventId,
      registrations: 3,
      confirmed: 2,
      checkedIn: 2,
      attendanceRate: 100,
    });
    expect(response.body.data.sessions).toHaveLength(2);
    expect(response.body.data.timeline.length).toBeGreaterThan(0);
  });

  it('filters organization dashboard by event date', async () => {
    const eventDay = wibDate(new Date(now.getTime() - 86_400_000));
    const included = await ownerAgent.get(
      `/api/v1/organizations/${organizationId}/reports/dashboard?dateFrom=${eventDay}&dateTo=${eventDay}`,
    );
    expect(included.status).toBe(200);
    expect(included.body.data.totals.events).toBe(1);

    const tomorrow = new Date(now.getTime() + 2 * 86_400_000).toISOString().slice(0, 10);
    const excluded = await ownerAgent.get(
      `/api/v1/organizations/${organizationId}/reports/dashboard?dateFrom=${tomorrow}`,
    );
    expect(excluded.status).toBe(200);
    expect(excluded.body.data.totals.events).toBe(0);
  });

  it('returns event report overview metrics', async () => {
    const response = await ownerAgent.get(`/api/v1/events/${eventId}/reports/overview`);
    expect(response.status).toBe(200);
    expect(response.body.data.registrations).toMatchObject({
      total: 3,
      confirmed: 2,
      pending: 1,
    });
    expect(response.body.data.attendance).toMatchObject({
      uniqueAttendees: 2,
      attendanceRate: 100,
      noShow: 0,
    });
    expect(response.body.data.sessions).toEqual([
      expect.objectContaining({ id: sessionOneId, checkedIn: 2, attendanceRate: 100 }),
      expect.objectContaining({ id: sessionTwoId, checkedIn: 1, attendanceRate: 50 }),
    ]);
  });

  it('applies event timezone boundaries to report date filters', async () => {
    const response = await ownerAgent.get(
      `/api/v1/events/${eventId}/reports/overview?dateFrom=${todayWib}&dateTo=${todayWib}`,
    );
    expect(response.status).toBe(200);
    expect(response.body.data.registrations.total).toBe(1);
    expect(response.body.data.registrations.pending).toBe(1);
    expect(response.body.data.attendance.uniqueAttendees).toBe(0);
  });

  it('returns paginated participant reports with checked-in session counts', async () => {
    const response = await ownerAgent.get(
      `/api/v1/events/${eventId}/reports/participants?status=confirmed&limit=1`,
    );
    expect(response.status).toBe(200);
    expect(response.body.data.items).toHaveLength(1);
    expect(response.body.data.meta).toMatchObject({
      page: 1,
      limit: 1,
      total: 2,
      totalPages: 2,
    });
    expect(response.body.data.items[0].checkedInSessions).toBeGreaterThan(0);
  });

  it('returns attendance matrix with summary and no-show calculation', async () => {
    const response = await ownerAgent.get(`/api/v1/events/${eventId}/reports/attendance`);
    expect(response.status).toBe(200);
    expect(response.body.data.summary).toMatchObject({
      eligible: 2,
      checkedIn: 2,
      noShow: 0,
      attendanceRate: 100,
    });
    expect(response.body.data.items).toHaveLength(2);
    expect(response.body.data.items[0].sessions).toHaveLength(2);
    expect(response.body.data.sessions[1]).toMatchObject({
      id: sessionTwoId,
      checkedIn: 1,
      eligible: 2,
      attendanceRate: 50,
    });
  });

  it('isolates reports from users outside the organization', async () => {
    const dashboard = await outsiderAgent.get(
      `/api/v1/organizations/${organizationId}/reports/dashboard`,
    );
    expect(dashboard.status).toBe(404);

    const eventReport = await outsiderAgent.get(`/api/v1/events/${eventId}/reports/overview`);
    expect(eventReport.status).toBe(404);
  });

  it('lets event staff view assigned reports but not export', async () => {
    const dashboard = await staffAgent.get(
      `/api/v1/organizations/${organizationId}/reports/dashboard`,
    );
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.data.totals.events).toBe(1);

    const overview = await staffAgent.get(`/api/v1/events/${eventId}/reports/overview`);
    expect(overview.status).toBe(200);

    const exportResponse = await staffAgent.get(
      `/api/v1/events/${eventId}/reports/participants/export?format=csv`,
    );
    expect(exportResponse.status).toBe(403);
  });

  it('exports participant and attendance reports as CSV and XLSX', async () => {
    const participantCsv = await ownerAgent.get(
      `/api/v1/events/${eventId}/reports/participants/export?format=csv`,
    );
    expect(participantCsv.status).toBe(200);
    expect(participantCsv.headers['content-type']).toContain('text/csv');
    expect(participantCsv.text).toContain('No. Registrasi');
    expect(participantCsv.text).toContain('Peserta Satu');

    const participantXlsx = await ownerAgent
      .get(`/api/v1/events/${eventId}/reports/participants/export?format=xlsx`)
      .buffer(true)
      .parse(binaryParser);
    expect(participantXlsx.status).toBe(200);
    expect(participantXlsx.headers['content-type']).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(participantXlsx.body);
    expect(workbook.getWorksheet('Peserta')?.rowCount).toBe(4);

    const attendanceCsv = await ownerAgent.get(
      `/api/v1/events/${eventId}/reports/attendance/export?format=csv`,
    );
    expect(attendanceCsv.status).toBe(200);
    expect(attendanceCsv.text).toContain('Tidak hadir');
    expect(attendanceCsv.text).toContain('Sesi Workshop');
  });
});

describe('admin reports and audit logs', () => {
  it('returns extended platform dashboard aggregates and growth', async () => {
    const response = await adminAgent.get('/api/v1/admin/dashboard');
    expect(response.status).toBe(200);
    expect(response.body.data.users.total).toBeGreaterThanOrEqual(3);
    expect(response.body.data.organizations.total).toBeGreaterThanOrEqual(1);
    expect(response.body.data.events.total).toBeGreaterThanOrEqual(1);
    expect(response.body.data.registrations.total).toBeGreaterThanOrEqual(3);
    expect(response.body.data.attendance.uniqueAttendees).toBeGreaterThanOrEqual(2);
    expect(response.body.data.growth).toHaveLength(30);
    expect(response.body.data.recentAudit.length).toBeGreaterThan(0);

    const overview = await adminAgent.get('/api/v1/admin/reports/overview');
    expect(overview.status).toBe(200);
    expect(overview.body.data.registrations.total).toBeGreaterThanOrEqual(3);
  });

  it('filters and paginates audit logs', async () => {
    const response = await adminAgent.get(
      `/api/v1/admin/audit-logs?organizationId=${organizationId}&action=event.create&page=1&limit=1`,
    );
    expect(response.status).toBe(200);
    expect(response.body.data.items).toHaveLength(1);
    expect(response.body.data.items[0]).toMatchObject({
      action: 'event.create',
      entityType: 'event',
      organization: { id: organizationId },
    });
    expect(response.body.meta.limit).toBe(1);
    expect(response.body.meta.total).toBeGreaterThanOrEqual(1);
    expect(response.body.meta.totalPages).toBeGreaterThanOrEqual(1);
  });

  it('restricts audit logs and admin reports to super admin', async () => {
    const audit = await ownerAgent.get('/api/v1/admin/audit-logs');
    expect(audit.status).toBe(403);

    const report = await ownerAgent.get('/api/v1/admin/reports/overview');
    expect(report.status).toBe(403);
  });

  it('exports the admin report as CSV and XLSX', async () => {
    const csv = await adminAgent.get('/api/v1/admin/reports/export?format=csv');
    expect(csv.status).toBe(200);
    expect(csv.text).toContain('Total pengguna');
    expect(csv.text).toContain('Tanggal');

    const xlsx = await adminAgent
      .get('/api/v1/admin/reports/export?format=xlsx')
      .buffer(true)
      .parse(binaryParser);
    expect(xlsx.status).toBe(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(xlsx.body);
    expect(workbook.getWorksheet('Ringkasan')).toBeTruthy();
    expect(workbook.getWorksheet('Pertumbuhan')).toBeTruthy();
  });
});
