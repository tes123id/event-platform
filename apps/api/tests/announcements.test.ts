import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { db, pool } from '../src/db/client';
import { attendances, auditLogs, organizations, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const ownerEmail = `announcement-owner-${suffix}@example.com`;

const ownerAgent = request.agent(app);
let userId: string | undefined;
let organizationId: string | undefined;
let eventId: string | undefined;
let sessionId: string | undefined;
let emptySessionId: string | undefined;
let confirmedRegistrationId: string | undefined;

async function login(agent: ReturnType<typeof request.agent>, email: string): Promise<void> {
  const response = await agent.post('/api/v1/auth/login').send({ email, password });
  expect(response.status).toBe(200);
}

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const created = await db
    .insert(users)
    .values({
      name: 'Announcement Owner',
      email: ownerEmail,
      passwordHash,
      status: 'approved',
      approvedAt: new Date(),
      canCreateOrganization: true,
    })
    .returning({ id: users.id });
  userId = created[0]?.id;
  expect(userId).toBeTruthy();
  await login(ownerAgent, ownerEmail);

  const organization = await ownerAgent.post('/api/v1/organizations').send({
    name: `Announcement Org ${suffix}`,
  });
  expect(organization.status).toBe(201);
  organizationId = organization.body.data.organization.id;

  const event = await ownerAgent.post(`/api/v1/organizations/${organizationId}/events`).send({
    name: `Announcement Event ${suffix}`,
    locationType: 'online',
    onlineUrl: 'https://example.com/announcement',
    timezone: 'Asia/Jakarta',
    startsAt: new Date(Date.now() + 86_400_000).toISOString(),
    endsAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
    registrationType: 'closed',
    registrationApprovalMode: 'auto_confirm',
    visibility: 'private',
  });
  expect(event.status).toBe(201);
  eventId = event.body.data.event.id;

  const session = await ownerAgent.post(`/api/v1/events/${eventId}/sessions`).send({
    name: 'Sesi Pengumuman',
    startsAt: new Date(Date.now() + 86_400_000).toISOString(),
    endsAt: new Date(Date.now() + 90_000_000).toISOString(),
  });
  expect(session.status).toBe(201);
  sessionId = session.body.data.session.id;

  const emptySession = await ownerAgent.post(`/api/v1/events/${eventId}/sessions`).send({
    name: 'Sesi Tanpa Kehadiran',
    startsAt: new Date(Date.now() + 100_000_000).toISOString(),
    endsAt: new Date(Date.now() + 104_400_000).toISOString(),
  });
  expect(emptySession.status).toBe(201);
  emptySessionId = emptySession.body.data.session.id;

  const confirmed = await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
    name: 'Peserta Confirmed',
    email: `confirmed-${suffix}@example.com`,
    status: 'confirmed',
  });
  expect(confirmed.status).toBe(201);
  confirmedRegistrationId = confirmed.body.data.registration.id;

  await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
    name: 'Peserta Confirmed Dua',
    email: `confirmed-two-${suffix}@example.com`,
    status: 'confirmed',
  });

  await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
    name: 'Peserta Pending',
    email: `pending-${suffix}@example.com`,
    status: 'pending',
  });

  const noEmail = await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
    name: 'Peserta Tanpa Email',
    phone: '081234567899',
    status: 'confirmed',
  });
  expect(noEmail.status).toBe(201);

  await db.insert(attendances).values({
    sessionId: sessionId!,
    registrationId: confirmedRegistrationId!,
    method: 'manual',
    checkedInAt: new Date(),
  });
});

afterAll(async () => {
  if (organizationId) {
    if (confirmedRegistrationId) {
      await db.delete(attendances).where(eq(attendances.registrationId, confirmedRegistrationId));
    }
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, organizationId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
  }

  if (userId) {
    await db.delete(auditLogs).where(eq(auditLogs.entityId, userId));
    await db.delete(users).where(eq(users.id, userId));
  }

  await pool.end();
});

describe('event announcements', () => {
  it('starts with an empty announcement history', async () => {
    const response = await ownerAgent.get(`/api/v1/events/${eventId}/announcements`);
    expect(response.status).toBe(200);
    expect(response.body.data.items).toEqual([]);
  });

  it('sends an announcement to confirmed participants with email', async () => {
    const response = await ownerAgent.post(`/api/v1/events/${eventId}/announcements`).send({
      subject: 'Informasi check-in',
      message: 'Check-in dibuka 30 menit sebelum sesi dimulai.',
      audience: 'confirmed',
    });

    expect(response.status).toBe(201);
    expect(response.body.data.announcement).toMatchObject({
      subject: 'Informasi check-in',
      audience: 'confirmed',
      channels: ['email'],
      recipientCount: 2,
    });
    expect(
      response.body.data.announcement.sentCount + response.body.data.announcement.failedCount,
    ).toBe(2);
  });

  it('sends to pending and checked-in audiences', async () => {
    const pending = await ownerAgent.post(`/api/v1/events/${eventId}/announcements`).send({
      subject: 'Pengingat persetujuan',
      message: 'Registrasi Anda masih menunggu persetujuan penyelenggara.',
      audience: 'pending',
    });
    expect(pending.status).toBe(201);
    expect(pending.body.data.announcement.recipientCount).toBe(1);

    const checkedIn = await ownerAgent.post(`/api/v1/events/${eventId}/announcements`).send({
      subject: 'Terima kasih telah hadir',
      message: 'Terima kasih telah mengikuti sesi ini.',
      audience: 'checked_in',
      sessionId,
    });
    expect(checkedIn.status).toBe(201);
    expect(checkedIn.body.data.announcement).toMatchObject({
      audience: 'checked_in',
      recipientCount: 1,
      sessionId,
    });
  });

  it('rejects an audience with no email recipients', async () => {
    const response = await ownerAgent.post(`/api/v1/events/${eventId}/announcements`).send({
      subject: 'Sesi tanpa peserta',
      message: 'Pesan ini tidak memiliki penerima.',
      audience: 'checked_in',
      sessionId: emptySessionId,
    });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('NO_RECIPIENTS');
  });

  it('rejects WhatsApp when the integration is not configured', async () => {
    const response = await ownerAgent.post(`/api/v1/events/${eventId}/announcements`).send({
      subject: 'Pengumuman WhatsApp',
      message: 'Pesan ini membutuhkan integrasi WhatsApp.',
      audience: 'confirmed',
      channels: ['whatsapp'],
    });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('WHATSAPP_NOT_AVAILABLE');
  });

  it('returns announcement history with delivery counts', async () => {
    const response = await ownerAgent.get(`/api/v1/events/${eventId}/announcements`);
    expect(response.status).toBe(200);
    expect(response.body.data.items).toHaveLength(3);
    expect(response.body.data.items[0]).toMatchObject({
      subject: 'Terima kasih telah hadir',
      recipientCount: 1,
    });
    expect(
      response.body.data.items.every(
        (item: { createdByName: string }) => item.createdByName === 'Announcement Owner',
      ),
    ).toBe(true);
  });
});
