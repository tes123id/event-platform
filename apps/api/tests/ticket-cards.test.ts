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
const ownerEmail = `ticket-owner-${suffix}@example.com`;
const ownerAgent = request.agent(app);
const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z8WQAAAAASUVORK5CYII=',
  'base64',
);

let organizationId: string | undefined;
let eventId: string | undefined;
let registrationId: string | undefined;
let pendingRegistrationId: string | undefined;
let ownerId: string | undefined;
const uploadedImageUrls: string[] = [];

async function login(agent: ReturnType<typeof request.agent>, email: string) {
  const response = await agent.post('/api/v1/auth/login').send({ email, password });
  expect(response.status).toBe(200);
}

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const created = await db
    .insert(users)
    .values({
      name: 'Ticket Owner',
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
    name: `Ticket Org ${suffix}`,
  });
  expect(organization.status).toBe(201);
  organizationId = organization.body.data.organization.id;

  const event = await ownerAgent.post(`/api/v1/organizations/${organizationId}/events`).send({
    name: `Ticket Event ${suffix}`,
    locationType: 'physical',
    locationName: 'Bandung Conference Center',
    address: 'Bandung',
    timezone: 'Asia/Jakarta',
    startsAt: '2027-12-01T02:00:00.000Z',
    endsAt: '2027-12-01T10:00:00.000Z',
    registrationType: 'closed',
    registrationApprovalMode: 'auto_confirm',
    visibility: 'private',
  });
  expect(event.status).toBe(201);
  eventId = event.body.data.event.id;

  const participant = await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
    name: 'Peserta Tiket',
    email: `ticket-${suffix}@example.com`,
    status: 'confirmed',
  });
  expect(participant.status).toBe(201);
  registrationId = participant.body.data.registration.id;

  const pending = await ownerAgent.post(`/api/v1/events/${eventId}/participants`).send({
    name: 'Peserta Pending Tiket',
    email: `pending-ticket-${suffix}@example.com`,
    status: 'pending',
  });
  expect(pending.status).toBe(201);
  pendingRegistrationId = pending.body.data.registration.id;
});

afterAll(async () => {
  for (const url of uploadedImageUrls) {
    const relative = url.replace('/uploads/', '');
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

describe('ticket card personalization', () => {
  it('starts with default ticket card settings', async () => {
    const response = await ownerAgent.get(`/api/v1/events/${eventId}/ticket-card/settings`);

    expect(response.status).toBe(200);
    expect(response.body.data.settings).toEqual({
      backgroundImageUrl: null,
      headerImageUrl: null,
      accentColor: '#4f46e5',
      showHeaderText: true,
    });
  });

  it('returns default-styled ticket data for a confirmed participant', async () => {
    const response = await ownerAgent.get(
      `/api/v1/events/${eventId}/ticket-card/${registrationId}`,
    );

    expect(response.status).toBe(200);
    expect(response.body.data.card).toMatchObject({
      participantName: 'Peserta Tiket',
      eventName: `Ticket Event ${suffix}`,
      location: 'Bandung Conference Center, Bandung',
      backgroundImageUrl: null,
      headerImageUrl: null,
      accentColor: '#4f46e5',
      showHeaderText: true,
    });
    expect(response.body.data.card.qrImageDataUrl).toContain('data:image/png;base64,');
  });

  it('rejects non-confirmed participants for single ticket data', async () => {
    const response = await ownerAgent.get(
      `/api/v1/events/${eventId}/ticket-card/${pendingRegistrationId}`,
    );

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('REGISTRATION_NOT_CONFIRMED');
  });

  it('uploads background and header images', async () => {
    const background = await ownerAgent
      .post(`/api/v1/events/${eventId}/ticket-card/background`)
      .attach('file', tinyPng, { filename: 'background.png', contentType: 'image/png' });

    expect(background.status).toBe(200);
    expect(background.body.data.settings.backgroundImageUrl).toContain(
      '/uploads/ticket-customization/',
    );
    uploadedImageUrls.push(background.body.data.settings.backgroundImageUrl);

    const header = await ownerAgent
      .post(`/api/v1/events/${eventId}/ticket-card/header`)
      .attach('file', tinyPng, { filename: 'header.png', contentType: 'image/png' });

    expect(header.status).toBe(200);
    expect(header.body.data.settings.headerImageUrl).toContain('/uploads/ticket-customization/');
    expect(header.body.data.settings.backgroundImageUrl).toBe(
      background.body.data.settings.backgroundImageUrl,
    );
    uploadedImageUrls.push(header.body.data.settings.headerImageUrl);
  });

  it('rejects invalid image types and signatures', async () => {
    const wrongMime = await ownerAgent
      .post(`/api/v1/events/${eventId}/ticket-card/header`)
      .attach('file', Buffer.from('not an image'), {
        filename: 'header.txt',
        contentType: 'text/plain',
      });

    expect(wrongMime.status).toBe(422);
    expect(wrongMime.body.error.code).toBe('INVALID_FILE_TYPE');

    const wrongSignature = await ownerAgent
      .post(`/api/v1/events/${eventId}/ticket-card/header`)
      .attach('file', Buffer.from('not really a png'), {
        filename: 'header.png',
        contentType: 'image/png',
      });

    expect(wrongSignature.status).toBe(422);
    expect(wrongSignature.body.error.code).toBe('INVALID_FILE_TYPE');
  });

  it('updates accent color and validates hex colors', async () => {
    const updated = await ownerAgent
      .patch(`/api/v1/events/${eventId}/ticket-card/settings`)
      .send({ accentColor: '#0F766E' });

    expect(updated.status).toBe(200);
    expect(updated.body.data.settings.accentColor).toBe('#0f766e');

    const invalid = await ownerAgent
      .patch(`/api/v1/events/${eventId}/ticket-card/settings`)
      .send({ accentColor: 'hijau' });

    expect(invalid.status).toBe(422);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('toggles header info text without resetting other settings', async () => {
    const hidden = await ownerAgent
      .patch(`/api/v1/events/${eventId}/ticket-card/settings`)
      .send({ showHeaderText: false });

    expect(hidden.status).toBe(200);
    expect(hidden.body.data.settings).toEqual({
      backgroundImageUrl: uploadedImageUrls[0],
      headerImageUrl: uploadedImageUrls[1],
      accentColor: '#0f766e',
      showHeaderText: false,
    });

    const invalid = await ownerAgent
      .patch(`/api/v1/events/${eventId}/ticket-card/settings`)
      .send({ showHeaderText: 'sembunyi' });

    expect(invalid.status).toBe(422);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');

    const empty = await ownerAgent.patch(`/api/v1/events/${eventId}/ticket-card/settings`).send({});

    expect(empty.status).toBe(422);
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('applies personalization to single and public ticket data', async () => {
    const single = await ownerAgent.get(`/api/v1/events/${eventId}/ticket-card/${registrationId}`);

    expect(single.status).toBe(200);
    expect(single.body.data.card).toMatchObject({
      backgroundImageUrl: uploadedImageUrls[0],
      headerImageUrl: uploadedImageUrls[1],
      accentColor: '#0f766e',
      showHeaderText: false,
    });

    const qr = await ownerAgent.get(`/api/v1/events/${eventId}/registrations/${registrationId}/qr`);
    expect(qr.status).toBe(200);
    const token = (qr.body.data.qr.ticketUrl as string).split('/q/')[1];
    expect(token).toBeTruthy();

    const publicTicket = await request(app).get(`/api/v1/public/tickets/${token}`);
    expect(publicTicket.status).toBe(200);
    expect(publicTicket.body.data.ticket.ticketCard).toEqual({
      backgroundImageUrl: uploadedImageUrls[0],
      headerImageUrl: uploadedImageUrls[1],
      accentColor: '#0f766e',
      showHeaderText: false,
    });
  });

  it('deletes background and header images', async () => {
    const backgroundDeleted = await ownerAgent.delete(
      `/api/v1/events/${eventId}/ticket-card/background`,
    );
    expect(backgroundDeleted.status).toBe(200);
    expect(backgroundDeleted.body.data.settings.backgroundImageUrl).toBeNull();

    const headerDeleted = await ownerAgent.delete(`/api/v1/events/${eventId}/ticket-card/header`);
    expect(headerDeleted.status).toBe(200);
    expect(headerDeleted.body.data.settings.headerImageUrl).toBeNull();
    expect(headerDeleted.body.data.settings.accentColor).toBe('#0f766e');
    expect(headerDeleted.body.data.settings.showHeaderText).toBe(false);
  });
});
