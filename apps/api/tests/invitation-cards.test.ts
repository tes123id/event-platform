import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { env } from '../src/config/env';
import { db, pool } from '../src/db/client';
import { auditLogs, organizations, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const ownerEmail = `invitation-owner-${suffix}@example.com`;
const ownerAgent = request.agent(app);
const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z8WQAAAAASUVORK5CYII=',
  'base64',
);

let organizationId: string | undefined;
let eventId: string | undefined;
let registrationId: string | undefined;
let ownerId: string | undefined;
let uploadedTemplateUrl: string | undefined;

async function login(agent: ReturnType<typeof request.agent>, email: string) {
  const response = await agent.post('/api/v1/auth/login').send({ email, password });
  expect(response.status).toBe(200);
}

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const created = await db
    .insert(users)
    .values({
      name: 'Invitation Owner',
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
    name: `Invitation Org ${suffix}`,
  });
  expect(organization.status).toBe(201);
  organizationId = organization.body.data.organization.id;

  const event = await ownerAgent.post(`/api/v1/organizations/${organizationId}/events`).send({
    name: `Invitation Event ${suffix}`,
    locationType: 'physical',
    locationName: 'Jakarta Convention Center',
    address: 'Jakarta',
    timezone: 'Asia/Jakarta',
    startsAt: '2027-11-01T02:00:00.000Z',
    endsAt: '2027-11-01T10:00:00.000Z',
    registrationType: 'closed',
    registrationApprovalMode: 'auto_confirm',
    visibility: 'private',
  });
  expect(event.status).toBe(201);
  eventId = event.body.data.event.id;

  const participant = await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
    name: 'Peserta Kartu Undangan',
    email: `card-${suffix}@example.com`,
    status: 'confirmed',
  });
  expect(participant.status).toBe(201);
  registrationId = participant.body.data.registration.id;

  await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
    name: 'Peserta Pending',
    email: `pending-card-${suffix}@example.com`,
    status: 'pending',
  });
});

afterAll(async () => {
  if (uploadedTemplateUrl) {
    const relative = uploadedTemplateUrl.replace('/uploads/', '');
    await unlink(path.resolve(env.UPLOAD_DIR, relative)).catch(() => undefined);
  }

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

describe('invitation card templates and participant cards', () => {
  it('starts without a template', async () => {
    const response = await ownerAgent.get(`/api/v1/events/${eventId}/invitation-cards/settings`);

    expect(response.status).toBe(200);
    expect(response.body.data.settings).toEqual({
      orientation: 'portrait',
      templateUrl: null,
      accentColor: '#4f46e5',
      panelColor: '#ffffff',
      textColor: '#0f172a',
      heading: 'KARTU UNDANGAN',
      panelPosition: 'bottom',
      qrPosition: 'right',
    });
  });

  it('lists only confirmed participants for invitation cards', async () => {
    const response = await ownerAgent.get(`/api/v1/events/${eventId}/invitation-cards`);

    expect(response.status).toBe(200);
    expect(response.body.data.items).toHaveLength(1);
    expect(response.body.data.items[0]).toMatchObject({
      registrationId,
      participantName: 'Peserta Kartu Undangan',
      qrActive: true,
    });
  });

  it('rejects batch card data when no template is uploaded', async () => {
    const response = await ownerAgent.get(`/api/v1/events/${eventId}/invitation-cards/batch`);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('INVITATION_CARD_NOT_CONFIGURED');
  });

  it('uploads a landscape template', async () => {
    const response = await ownerAgent
      .post(`/api/v1/events/${eventId}/invitation-cards/template`)
      .field('orientation', 'landscape')
      .attach('file', tinyPng, { filename: 'template.png', contentType: 'image/png' });

    expect(response.status).toBe(200);
    expect(response.body.data.settings).toMatchObject({
      orientation: 'landscape',
      templateUrl: expect.stringContaining('/uploads/invitation-templates/'),
    });

    uploadedTemplateUrl = response.body.data.settings.templateUrl;
  });

  it('rejects invalid template file types', async () => {
    const response = await ownerAgent
      .post(`/api/v1/events/${eventId}/invitation-cards/template`)
      .attach('file', Buffer.from('not an image'), {
        filename: 'template.txt',
        contentType: 'text/plain',
      });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('INVALID_FILE_TYPE');
  });

  it('updates card customization and rejects invalid colors', async () => {
    const updated = await ownerAgent
      .patch(`/api/v1/events/${eventId}/invitation-cards/settings`)
      .send({
        accentColor: '#BE123C',
        panelColor: '#0F172A',
        textColor: '#F8FAFC',
        heading: 'Undangan Spesial',
        panelPosition: 'top',
        qrPosition: 'left',
      });

    expect(updated.status).toBe(200);
    expect(updated.body.data.settings).toMatchObject({
      orientation: 'landscape',
      accentColor: '#be123c',
      panelColor: '#0f172a',
      textColor: '#f8fafc',
      heading: 'Undangan Spesial',
      panelPosition: 'top',
      qrPosition: 'left',
    });

    const invalid = await ownerAgent
      .patch(`/api/v1/events/${eventId}/invitation-cards/settings`)
      .send({ accentColor: 'merah' });

    expect(invalid.status).toBe(422);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns auto-filled card data with participant and QR', async () => {
    const response = await ownerAgent.get(
      `/api/v1/events/${eventId}/invitation-cards/${registrationId}`,
    );

    expect(response.status).toBe(200);
    expect(response.body.data.card).toMatchObject({
      participantName: 'Peserta Kartu Undangan',
      eventName: `Invitation Event ${suffix}`,
      location: 'Jakarta Convention Center, Jakarta',
      orientation: 'landscape',
      templateUrl: uploadedTemplateUrl,
      accentColor: '#be123c',
      panelColor: '#0f172a',
      textColor: '#f8fafc',
      heading: 'Undangan Spesial',
      panelPosition: 'top',
      qrPosition: 'left',
    });
    expect(response.body.data.card.eventStartsAt).toBeTruthy();
    expect(response.body.data.card.qrImageDataUrl).toContain('data:image/png;base64,');
  });

  it('returns batch card data for confirmed participants with active QR', async () => {
    const response = await ownerAgent.get(`/api/v1/events/${eventId}/invitation-cards/batch`);

    expect(response.status).toBe(200);
    expect(response.body.data.items).toHaveLength(1);
    expect(response.body.data.items[0]).toMatchObject({
      participantName: 'Peserta Kartu Undangan',
      registrationNumber: expect.any(String),
      eventName: `Invitation Event ${suffix}`,
      orientation: 'landscape',
      templateUrl: uploadedTemplateUrl,
      accentColor: '#be123c',
      panelColor: '#0f172a',
      textColor: '#f8fafc',
      heading: 'Undangan Spesial',
      panelPosition: 'top',
      qrPosition: 'left',
    });
    expect(response.body.data.items[0].qrImageDataUrl).toContain('data:image/png;base64,');
  });

  it('updates orientation and deletes the template', async () => {
    const updated = await ownerAgent
      .patch(`/api/v1/events/${eventId}/invitation-cards/settings`)
      .send({ orientation: 'portrait' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.settings.orientation).toBe('portrait');

    const deleted = await ownerAgent.delete(`/api/v1/events/${eventId}/invitation-cards/template`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.data.settings.templateUrl).toBeNull();
  });
});
