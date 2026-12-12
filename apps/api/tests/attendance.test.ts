import { and, eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { db, pool } from '../src/db/client';
import {
  attendanceLogs,
  attendances,
  auditLogs,
  eventSessions,
  events,
  organizationMembers,
  organizations,
  users,
} from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const ownerEmail = `att-owner-${suffix}@example.com`;
const operatorEmail = `att-operator-${suffix}@example.com`;
const ownerAgent = request.agent(app);
const operatorAgent = request.agent(app);

let organizationId: string | undefined;
let eventId: string | undefined;
let secondEventId: string | undefined;
let sessionOneId: string | undefined;
let sessionTwoId: string | undefined;
let closedSessionId: string | undefined;
let secondEventSessionId: string | undefined;
let userId: string | undefined;
let operatorUserId: string | undefined;
let firstRegistrationId: string | undefined;
let firstToken: string | undefined;
let manualRegistrationId: string | undefined;
let secondEventRegistrationId: string | undefined;
let secondEventToken: string | undefined;
let firstAttendanceId: string | undefined;

async function login(agent: typeof ownerAgent, email: string) {
  const response = await agent.post('/api/v1/auth/login').send({ email, password });
  expect(response.status).toBe(200);
}

function isoOffset(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

async function createEvent(name: string): Promise<string> {
  const response = await ownerAgent.post(`/api/v1/organizations/${organizationId}/events`).send({
    name,
    locationType: 'physical',
    locationName: 'Aula ATT',
    timezone: 'Asia/Jakarta',
    startsAt: isoOffset(-300),
    endsAt: isoOffset(240),
    capacity: 100,
    registrationType: 'closed',
    registrationApprovalMode: 'manual_approval',
    visibility: 'private',
  });

  expect(response.status).toBe(201);
  return response.body.data.event.id;
}

async function createSession(
  event: string,
  name: string,
  startsInMinutes: number,
  endsInMinutes: number,
) {
  const response = await ownerAgent.post(`/api/v1/events/${event}/sessions`).send({
    name,
    startsAt: isoOffset(startsInMinutes),
    endsAt: isoOffset(endsInMinutes),
  });

  expect(response.status).toBe(201);
  return response.body.data.session.id;
}

async function publish(event: string) {
  const response = await ownerAgent.post(`/api/v1/events/${event}/publish`);
  expect(response.status).toBe(200);
}

async function createParticipant(event: string, name: string, email: string) {
  const response = await ownerAgent.post(`/api/v1/events/${event}/participants`).send({
    name,
    email,
    status: 'confirmed',
  });

  expect(response.status).toBe(201);
  return response.body.data.registration.id;
}

async function fetchToken(event: string, registration: string): Promise<string> {
  const response = await ownerAgent.get(`/api/v1/events/${event}/registrations/${registration}/qr`);
  expect(response.status).toBe(200);
  const ticketUrl = response.body.data.qr.ticketUrl as string;
  const token = ticketUrl.split('/q/')[1];
  expect(token).toBeTruthy();
  return token;
}

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const createdUsers = await db
    .insert(users)
    .values([
      {
        name: 'ATT Owner',
        email: ownerEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
        canCreateOrganization: true,
      },
      {
        name: 'ATT Operator',
        email: operatorEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
      },
    ])
    .returning({ id: users.id, email: users.email });

  userId = createdUsers.find((row) => row.email === ownerEmail)?.id;
  operatorUserId = createdUsers.find((row) => row.email === operatorEmail)?.id;
  expect(userId).toBeTruthy();
  expect(operatorUserId).toBeTruthy();

  await login(ownerAgent, ownerEmail);

  const organization = await ownerAgent.post('/api/v1/organizations').send({
    name: 'ATT Attendance Organization',
  });
  expect(organization.status).toBe(201);
  organizationId = organization.body.data.organization.id;

  await db.insert(organizationMembers).values({
    organizationId: organizationId!,
    userId: operatorUserId!,
    roleKey: 'checkin_operator',
    status: 'active',
  });

  eventId = await createEvent('ATT Attendance Event');
  sessionOneId = await createSession(eventId, 'Sesi Utama', -30, 120);
  sessionTwoId = await createSession(eventId, 'Sesi Operator', -20, 120);
  closedSessionId = await createSession(eventId, 'Sesi Lampau', -180, -120);
  await publish(eventId);

  const staff = await ownerAgent.post(`/api/v1/events/${eventId}/staff`).send({
    userId: operatorUserId,
    roleKey: 'checkin_operator',
    allSessions: false,
    sessionIds: [sessionTwoId],
  });
  expect(staff.status).toBe(201);

  secondEventId = await createEvent('ATT Second Event');
  secondEventSessionId = await createSession(secondEventId, 'Sesi Event Kedua', -30, 120);
  await publish(secondEventId);

  firstRegistrationId = await createParticipant(
    eventId,
    'Peserta Scan',
    `scan-${suffix}@example.com`,
  );
  manualRegistrationId = await createParticipant(
    eventId,
    'Peserta Manual',
    `manual-${suffix}@example.com`,
  );
  secondEventRegistrationId = await createParticipant(
    secondEventId,
    'Peserta Event Lain',
    `other-${suffix}@example.com`,
  );

  firstToken = await fetchToken(eventId, firstRegistrationId);
  secondEventToken = await fetchToken(secondEventId, secondEventRegistrationId);
  await login(operatorAgent, operatorEmail);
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

  for (const id of [userId, operatorUserId]) {
    if (id) {
      await db.delete(users).where(eq(users.id, id));
    }
  }

  await pool.end();
});

describe('attendance scanner and manual check-in', () => {
  it('returns operator context with assigned event and session', async () => {
    const ownerContext = await ownerAgent.get('/api/v1/attendance/context');
    expect(ownerContext.status).toBe(200);
    const ownerEvent = ownerContext.body.data.events.find(
      (event: { id: string }) => event.id === eventId,
    );
    expect(ownerEvent).toBeTruthy();
    expect(ownerEvent.sessions.length).toBe(3);

    const operatorContext = await operatorAgent.get('/api/v1/attendance/context');
    expect(operatorContext.status).toBe(200);
    expect(operatorContext.body.data.events).toHaveLength(1);
    expect(operatorContext.body.data.events[0]).toMatchObject({
      id: eventId,
      name: 'ATT Attendance Event',
    });
    expect(operatorContext.body.data.events[0].sessions).toEqual([
      expect.objectContaining({ id: sessionTwoId, name: 'Sesi Operator' }),
    ]);
  });

  it('rejects an invalid QR token', async () => {
    const response = await ownerAgent.post('/api/v1/attendance/verify').send({
      sessionId: sessionOneId,
      qrToken: 'invalid-token',
    });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('QR_INVALID');
  });

  it('rejects a QR token from another event', async () => {
    const response = await ownerAgent.post('/api/v1/attendance/verify').send({
      sessionId: sessionOneId,
      qrToken: secondEventToken,
    });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('WRONG_EVENT');
  });

  it('rejects check-in outside the session window', async () => {
    const response = await ownerAgent.post('/api/v1/attendance/verify').send({
      sessionId: closedSessionId,
      qrToken: firstToken,
    });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CHECKIN_WINDOW_CLOSED');
  });

  it('allows only one of two concurrent scans for the same QR', async () => {
    const results = await Promise.all([
      ownerAgent.post('/api/v1/attendance/verify').send({
        sessionId: secondEventSessionId,
        qrToken: secondEventToken,
      }),
      ownerAgent.post('/api/v1/attendance/verify').send({
        sessionId: secondEventSessionId,
        qrToken: secondEventToken,
      }),
    ]);

    const statuses = results.map((result) => result.status).sort();
    expect(statuses).toEqual([200, 409]);
    const rejected = results.find((result) => result.status === 409);
    expect(rejected?.body.error.code).toBe('ALREADY_CHECKED_IN');
  });

  it('rejects a revoked QR token', async () => {
    const reissue = await ownerAgent.post(
      `/api/v1/events/${secondEventId}/registrations/${secondEventRegistrationId}/qr/reissue`,
    );
    expect(reissue.status).toBe(200);

    const response = await ownerAgent.post('/api/v1/attendance/verify').send({
      sessionId: secondEventSessionId,
      qrToken: secondEventToken,
    });

    expect(response.status).toBe(410);
    expect(response.body.error.code).toBe('QR_REVOKED');
  });

  it('previews participant info without creating attendance', async () => {
    const response = await ownerAgent.post('/api/v1/attendance/preview').send({
      sessionId: sessionOneId,
      qrToken: firstToken,
    });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      status: 'ready',
      participant: {
        name: 'Peserta Scan',
        registrationNumber: expect.stringContaining('ATT'),
      },
      session: { id: sessionOneId, name: 'Sesi Utama' },
      checkedInAt: null,
    });

    const list = await ownerAgent.get(
      `/api/v1/events/${eventId}/sessions/${sessionOneId}/attendances`,
    );
    expect(list.status).toBe(200);
    expect(list.body.data.items).toHaveLength(0);
  });

  it('checks in a participant by QR and prevents duplicates', async () => {
    const response = await ownerAgent.post('/api/v1/attendance/verify').send({
      sessionId: sessionOneId,
      qrToken: firstToken,
    });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      status: 'checked_in',
      participant: {
        name: 'Peserta Scan',
        registrationNumber: expect.stringContaining('ATT'),
      },
      session: { id: sessionOneId, name: 'Sesi Utama' },
    });

    const duplicate = await ownerAgent.post('/api/v1/attendance/verify').send({
      sessionId: sessionOneId,
      qrToken: firstToken,
    });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('ALREADY_CHECKED_IN');

    const auditRows = await db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.organizationId, organizationId!),
          eq(auditLogs.action, 'attendance.check_in'),
        ),
      );
    expect(auditRows.length).toBeGreaterThan(0);
  });

  it('previews an already checked-in participant', async () => {
    const response = await ownerAgent.post('/api/v1/attendance/preview').send({
      sessionId: sessionOneId,
      qrToken: firstToken,
    });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      status: 'already_checked_in',
      participant: { name: 'Peserta Scan' },
      checkedInAt: expect.any(String),
    });
  });

  it('lists session attendance and supports participant search', async () => {
    const list = await ownerAgent.get(
      `/api/v1/events/${eventId}/sessions/${sessionOneId}/attendances`,
    );
    expect(list.status).toBe(200);
    expect(list.body.data.items).toHaveLength(1);
    expect(list.body.data.items[0]).toMatchObject({
      registrationId: firstRegistrationId,
      participantName: 'Peserta Scan',
      method: 'qr',
    });
    firstAttendanceId = list.body.data.items[0].id;

    const search = await ownerAgent.get(
      `/api/v1/events/${eventId}/attendance/search?q=${encodeURIComponent('Peserta Manual')}`,
    );
    expect(search.status).toBe(200);
    expect(search.body.data.items).toHaveLength(1);
    expect(search.body.data.items[0]).toMatchObject({
      registrationId: manualRegistrationId,
      participantName: 'Peserta Manual',
      status: 'confirmed',
    });

    const allParticipants = await ownerAgent.get(
      `/api/v1/events/${eventId}/attendance/search?sessionId=${sessionOneId}`,
    );
    expect(allParticipants.status).toBe(200);
    expect(allParticipants.body.data.items).toHaveLength(2);
    expect(
      allParticipants.body.data.items.find(
        (item: { registrationId: string }) => item.registrationId === firstRegistrationId,
      ),
    ).toMatchObject({ checkedInAt: expect.any(String) });
  });

  it('checks in a participant manually', async () => {
    const response = await ownerAgent.post('/api/v1/attendance/manual').send({
      sessionId: sessionOneId,
      registrationId: manualRegistrationId,
      notes: 'Verifikasi meja resepsionis',
    });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      status: 'checked_in',
      participant: { name: 'Peserta Manual' },
    });

    const duplicate = await ownerAgent.post('/api/v1/attendance/manual').send({
      sessionId: sessionOneId,
      registrationId: manualRegistrationId,
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('ALREADY_CHECKED_IN');
  });

  it('enforces operator session scope and correction permissions', async () => {
    const assigned = await operatorAgent.post('/api/v1/attendance/verify').send({
      sessionId: sessionTwoId,
      qrToken: firstToken,
    });
    expect(assigned.status).toBe(200);
    expect(assigned.body.data.session.id).toBe(sessionTwoId);

    const outOfScopeScan = await operatorAgent.post('/api/v1/attendance/verify').send({
      sessionId: sessionOneId,
      qrToken: firstToken,
    });
    expect(outOfScopeScan.status).toBe(403);

    const outOfScopeManual = await operatorAgent.post('/api/v1/attendance/manual').send({
      sessionId: sessionOneId,
      registrationId: manualRegistrationId,
    });
    expect(outOfScopeManual.status).toBe(403);

    const outOfScopeList = await operatorAgent.get(
      `/api/v1/events/${eventId}/sessions/${sessionOneId}/attendances`,
    );
    expect(outOfScopeList.status).toBe(403);

    const revoke = await operatorAgent
      .post(`/api/v1/events/${eventId}/attendances/${firstAttendanceId}/revoke`)
      .send({ reason: 'Operator tidak berwenang mengoreksi.' });
    expect(revoke.status).toBe(403);
  });

  it('revokes an attendance and allows a new check-in afterwards', async () => {
    const revoke = await ownerAgent
      .post(`/api/v1/events/${eventId}/attendances/${firstAttendanceId}/revoke`)
      .send({ reason: 'Salah scan, ulangi check-in.' });
    expect(revoke.status).toBe(200);
    expect(revoke.body.data).toEqual({ revoked: true });

    const revokeAudit = await db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.organizationId, organizationId!),
          eq(auditLogs.action, 'attendance.revoke'),
        ),
      );
    expect(revokeAudit.length).toBeGreaterThan(0);

    const list = await ownerAgent.get(
      `/api/v1/events/${eventId}/sessions/${sessionOneId}/attendances`,
    );
    expect(list.status).toBe(200);
    expect(list.body.data.items).toHaveLength(1);
    expect(list.body.data.items[0].registrationId).toBe(manualRegistrationId);

    const recheck = await ownerAgent.post('/api/v1/attendance/verify').send({
      sessionId: sessionOneId,
      qrToken: firstToken,
    });
    expect(recheck.status).toBe(200);
    expect(recheck.body.data.participant.registrationNumber).toContain('ATT');
  });

  it('issues and verifies an event certificate', async () => {
    const settings = await ownerAgent
      .patch(`/api/v1/events/${eventId}/certificates/settings`)
      .send({
        enabled: true,
        title: 'Sertifikat Partisipasi ATT',
        signatoryName: 'Ketua ATT',
        signatoryRole: 'Ketua Penyelenggara',
        requirement: 'any_attendance',
      });
    expect(settings.status).toBe(200);

    const dashboard = await ownerAgent.get(`/api/v1/events/${eventId}/certificates`);
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.data.dashboard.summary.eligible).toBeGreaterThan(0);

    const candidate = dashboard.body.data.dashboard.candidates.find(
      (item: { registrationId: string }) => item.registrationId === firstRegistrationId,
    );
    expect(candidate).toMatchObject({
      eligible: true,
      certificate: null,
    });

    const issue = await ownerAgent
      .post(`/api/v1/events/${eventId}/certificates/issue`)
      .send({ registrationIds: [firstRegistrationId] });
    expect(issue.status).toBe(200);
    expect(issue.body.data.result).toMatchObject({
      requested: 1,
      issued: 1,
      skipped: 0,
      failed: 0,
    });

    const afterIssue = await ownerAgent.get(`/api/v1/events/${eventId}/certificates`);
    const issued = afterIssue.body.data.dashboard.candidates.find(
      (item: { registrationId: string }) => item.registrationId === firstRegistrationId,
    ).certificate;
    expect(issued).toMatchObject({
      participantName: 'Peserta Scan',
      title: 'Sertifikat Partisipasi ATT',
      revokedAt: null,
    });

    const publicCertificate = await request(app).get(`/api/v1/public/certificates/${issued.code}`);
    expect(publicCertificate.status).toBe(200);
    expect(publicCertificate.body.data.certificate).toMatchObject({
      participantName: 'Peserta Scan',
      eventName: 'ATT Attendance Event',
      status: 'valid',
    });

    const revoke = await ownerAgent
      .post(`/api/v1/events/${eventId}/certificates/${issued.id}/revoke`)
      .send({ reason: 'Kesalahan data peserta' });
    expect(revoke.status).toBe(200);

    const revoked = await request(app).get(`/api/v1/public/certificates/${issued.code}`);
    expect(revoked.body.data.certificate.status).toBe('revoked');
    expect(revoked.body.data.certificate.revocationReason).toBe('Kesalahan data peserta');
  });
});
