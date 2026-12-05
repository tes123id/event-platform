import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { db, pool } from '../src/db/client';
import {
  attendances,
  auditLogs,
  eventSessions,
  events,
  organizations,
  registrations,
  users,
} from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const ownerEmail = `delete-owner-${suffix}@example.com`;
const ownerAgent = request.agent(app);

let organizationId: string | undefined;
let eventId: string | undefined;
let sessionOneId: string | undefined;
let sessionTwoId: string | undefined;
let registrationId: string | undefined;
let ownerId: string | undefined;

async function login(agent: ReturnType<typeof request.agent>, email: string) {
  const response = await agent.post('/api/v1/auth/login').send({ email, password });
  expect(response.status).toBe(200);
}

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const created = await db
    .insert(users)
    .values({
      name: 'Delete Owner',
      email: ownerEmail,
      passwordHash,
      status: 'approved',
      approvedAt: new Date(),
      canCreateOrganization: true,
    })
    .returning({ id: users.id });
  ownerId = created[0]?.id;
  await login(ownerAgent, ownerEmail);

  const organization = await ownerAgent.post('/api/v1/organizations').send({
    name: `Delete Org ${suffix}`,
  });
  expect(organization.status).toBe(201);
  organizationId = organization.body.data.organization.id;

  const event = await ownerAgent.post(`/api/v1/organizations/${organizationId}/events`).send({
    name: `Delete Event ${suffix}`,
    locationType: 'online',
    onlineUrl: 'https://example.com/delete-event',
    timezone: 'Asia/Jakarta',
    startsAt: '2027-12-01T02:00:00.000Z',
    endsAt: '2027-12-01T10:00:00.000Z',
    registrationType: 'closed',
    registrationApprovalMode: 'auto_confirm',
    visibility: 'private',
  });
  expect(event.status).toBe(201);
  eventId = event.body.data.event.id;

  const sessionOne = await ownerAgent.post(`/api/v1/events/${eventId}/sessions`).send({
    name: 'Sesi Hapus',
    startsAt: '2027-12-01T02:30:00.000Z',
    endsAt: '2027-12-01T04:00:00.000Z',
  });
  expect(sessionOne.status).toBe(201);
  sessionOneId = sessionOne.body.data.session.id;

  const sessionTwo = await ownerAgent.post(`/api/v1/events/${eventId}/sessions`).send({
    name: 'Sesi Event Hapus',
    startsAt: '2027-12-01T04:30:00.000Z',
    endsAt: '2027-12-01T06:00:00.000Z',
  });
  expect(sessionTwo.status).toBe(201);
  sessionTwoId = sessionTwo.body.data.session.id;

  const participant = await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
    name: 'Peserta Hapus',
    email: `delete-participant-${suffix}@example.com`,
    status: 'confirmed',
  });
  expect(participant.status).toBe(201);
  registrationId = participant.body.data.registration.id;
});

afterAll(async () => {
  if (organizationId) {
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, organizationId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
  }
  if (ownerId) {
    await db.delete(auditLogs).where(eq(auditLogs.entityId, ownerId));
    await db.delete(users).where(eq(users.id, ownerId));
  }
  await pool.end();
});

describe('permanent deletion', () => {
  it('archives and restores a session', async () => {
    const archived = await ownerAgent.post(
      `/api/v1/events/${eventId}/sessions/${sessionOneId}/archive`,
    );
    expect(archived.status).toBe(200);
    expect(archived.body.data.session.status).toBe('archived');

    const restored = await ownerAgent.post(
      `/api/v1/events/${eventId}/sessions/${sessionOneId}/unarchive`,
    );
    expect(restored.status).toBe(200);
    expect(restored.body.data.session.status).toBe('scheduled');
  });

  it('deletes a session with attendance and its attendance records', async () => {
    await db.insert(attendances).values({
      sessionId: sessionOneId!,
      registrationId: registrationId!,
      method: 'manual',
      checkedInAt: new Date(),
    });

    const response = await ownerAgent
      .delete(`/api/v1/events/${eventId}/sessions/${sessionOneId}`)
      .send({ reason: 'Sesi dibuat untuk pengujian' });

    expect(response.status).toBe(200);
    expect(response.body.data.deleted).toBe(true);

    const sessionRows = await db
      .select({ id: eventSessions.id })
      .from(eventSessions)
      .where(eq(eventSessions.id, sessionOneId!));
    expect(sessionRows).toHaveLength(0);

    const attendanceRows = await db
      .select({ id: attendances.id })
      .from(attendances)
      .where(
        and(
          eq(attendances.sessionId, sessionOneId!),
          eq(attendances.registrationId, registrationId!),
        ),
      );
    expect(attendanceRows).toHaveLength(0);
  });

  it('archives and restores an event', async () => {
    const archived = await ownerAgent.post(`/api/v1/events/${eventId}/archive`);
    expect(archived.status).toBe(200);
    expect(archived.body.data.event.status).toBe('archived');

    const restored = await ownerAgent.post(`/api/v1/events/${eventId}/unarchive`);
    expect(restored.status).toBe(200);
    expect(restored.body.data.event.status).toBe('draft');
  });

  it('deletes an event with sessions, registrations, and attendance', async () => {
    await db.insert(attendances).values({
      sessionId: sessionTwoId!,
      registrationId: registrationId!,
      method: 'manual',
      checkedInAt: new Date(),
    });

    const response = await ownerAgent
      .delete(`/api/v1/events/${eventId}`)
      .send({ reason: 'Event pengujian sudah selesai' });

    expect(response.status).toBe(200);
    expect(response.body.data.deleted).toBe(true);

    const eventRows = await db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.id, eventId!));
    expect(eventRows).toHaveLength(0);

    const registrationRows = await db
      .select({ id: registrations.id })
      .from(registrations)
      .where(eq(registrations.eventId, eventId!));
    expect(registrationRows).toHaveLength(0);

    const attendanceRows = await db
      .select({ id: attendances.id })
      .from(attendances)
      .where(eq(attendances.sessionId, sessionTwoId!));
    expect(attendanceRows).toHaveLength(0);

    const auditRows = await db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(
        and(eq(auditLogs.organizationId, organizationId!), eq(auditLogs.action, 'event.delete')),
      );
    expect(auditRows).toHaveLength(1);
  });
});
