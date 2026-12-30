import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { env } from '../src/config/env';
import { db, pool } from '../src/db/client';
import { auditLogs, events, organizationMembers, organizations, users } from '../src/db/schema';
import { runEventStatusTransitions } from '../src/jobs/event-status.job';
import { hashPassword } from '../src/lib/crypto';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z8WQAAAAASUVORK5CYII=',
  'base64',
);
const uploadedImageUrls: string[] = [];
const ownerEmail = `ev-owner-${suffix}@example.com`;
const staffEmail = `ev-staff-${suffix}@example.com`;
const outsiderEmail = `ev-outsider-${suffix}@example.com`;

const ownerAgent = request.agent(app);
const staffAgent = request.agent(app);
const outsiderAgent = request.agent(app);

let organizationId: string | undefined;
let ownerUserId: string | undefined;
let staffUserId: string | undefined;
let eventId: string | undefined;
let sessionId: string | undefined;
let userIds: string[] = [];

async function login(agent: ReturnType<typeof request.agent>, email: string) {
  const response = await agent.post('/api/v1/auth/login').send({ email, password });
  expect(response.status).toBe(200);
}

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const created = await db
    .insert(users)
    .values([
      {
        name: 'EV Owner',
        email: ownerEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
        canCreateOrganization: true,
      },
      {
        name: 'EV Staff',
        email: staffEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
      },
      {
        name: 'EV Outsider',
        email: outsiderEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
      },
    ])
    .returning();

  userIds = created.map((user) => user.id);
  ownerUserId = created[0]?.id;
  staffUserId = created[1]?.id;

  await login(ownerAgent, ownerEmail);
  await login(staffAgent, staffEmail);
  await login(outsiderAgent, outsiderEmail);

  const organization = await ownerAgent.post('/api/v1/organizations').send({
    name: 'EV Event Organization',
    description: 'Organization for event tests',
  });
  expect(organization.status).toBe(201);
  organizationId = organization.body.data.organization.id;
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
  if (userIds.length > 0) {
    await db.delete(users).where(inArray(users.id, userIds));
  }
  await pool.end();
});

describe('events, sessions, staff, public pages, and status job', () => {
  it('creates a draft event', async () => {
    const response = await ownerAgent.post(`/api/v1/organizations/${organizationId}/events`).send({
      name: 'EV Conference',
      description: 'Event untuk pengujian alur event',
      locationType: 'physical',
      locationName: 'Jakarta Convention Center',
      address: 'Jakarta',
      timezone: 'Asia/Jakarta',
      startsAt: '2027-06-01T02:00:00.000Z',
      endsAt: '2027-06-01T10:00:00.000Z',
      capacity: 50,
      registrationType: 'open',
      registrationApprovalMode: 'auto_confirm',
      visibility: 'public',
    });

    expect(response.status).toBe(201);
    expect(response.body.data.event).toMatchObject({
      name: 'EV Conference',
      status: 'draft',
      visibility: 'public',
    });

    eventId = response.body.data.event.id;
  });

  it('blocks publishing without a session', async () => {
    const response = await ownerAgent.post(`/api/v1/events/${eventId}/publish`);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EVENT_REQUIRES_SESSION');
  });

  it('creates a session inside the event window', async () => {
    const response = await ownerAgent.post(`/api/v1/events/${eventId}/sessions`).send({
      name: 'Opening Session',
      location: 'Main Hall',
      startsAt: '2027-06-01T02:30:00.000Z',
      endsAt: '2027-06-01T04:00:00.000Z',
    });

    expect(response.status).toBe(201);
    expect(response.body.data.session).toMatchObject({
      name: 'Opening Session',
      status: 'scheduled',
    });
    expect(response.body.data.session.checkinOpensAt).toBeTruthy();

    sessionId = response.body.data.session.id;
  });

  it('publishes the event and exposes it on the public catalog', async () => {
    const publish = await ownerAgent.post(`/api/v1/events/${eventId}/publish`);
    expect(publish.status).toBe(200);
    expect(publish.body.data.event.status).toBe('published');

    const catalog = await request(app).get('/api/v1/public/events');
    expect(catalog.status).toBe(200);
    expect(catalog.body.data.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: eventId })]),
    );

    const detail = await request(app).get(`/api/v1/public/events/${publish.body.data.event.slug}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.event.registration.open).toBe(true);
    expect(detail.body.data.event.sessions).toHaveLength(1);
  });

  it('enforces tenant isolation for event access', async () => {
    const outsider = await outsiderAgent.get(`/api/v1/events/${eventId}`);
    expect(outsider.status).toBe(404);

    const outsiderList = await outsiderAgent.get(`/api/v1/organizations/${organizationId}/events`);
    expect(outsiderList.status).toBe(404);
  });

  it('allows an org event staff member to view but not edit the event', async () => {
    await db.insert(organizationMembers).values({
      organizationId: organizationId!,
      userId: staffUserId!,
      roleKey: 'event_staff',
      status: 'active',
    });

    const assignment = await ownerAgent.post(`/api/v1/events/${eventId}/staff`).send({
      userId: staffUserId,
      roleKey: 'event_staff',
      allSessions: true,
    });

    expect(assignment.status).toBe(201);

    const notifications = await staffAgent.get('/api/v1/notifications');
    expect(notifications.status).toBe(200);
    expect(notifications.body.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'event.staff.assigned',
          url: `/app/events/${eventId}`,
        }),
      ]),
    );

    const view = await staffAgent.get(`/api/v1/events/${eventId}`);
    expect(view.status).toBe(200);
    expect(view.body.data.event.permissions).toEqual(
      expect.arrayContaining(['participant.manage']),
    );

    const edit = await staffAgent.patch(`/api/v1/events/${eventId}`).send({ name: 'Tidak boleh' });
    expect(edit.status).toBe(403);

    const list = await staffAgent.get(`/api/v1/organizations/${organizationId}/events`);
    expect(list.status).toBe(200);
    expect(list.body.data.items).toHaveLength(1);
  });

  it('uploads, displays on the public page, and removes an event poster', async () => {
    const wrongType = await ownerAgent
      .post(`/api/v1/events/${eventId}/poster`)
      .attach('file', Buffer.from('not an image'), {
        filename: 'poster.txt',
        contentType: 'text/plain',
      });
    expect(wrongType.status).toBe(422);
    expect(wrongType.body.error.code).toBe('INVALID_FILE_TYPE');

    const wrongSignature = await ownerAgent
      .post(`/api/v1/events/${eventId}/poster`)
      .attach('file', Buffer.from('not really a png'), {
        filename: 'poster.png',
        contentType: 'image/png',
      });
    expect(wrongSignature.status).toBe(422);
    expect(wrongSignature.body.error.code).toBe('INVALID_FILE_TYPE');

    const staffUpload = await staffAgent
      .post(`/api/v1/events/${eventId}/poster`)
      .attach('file', tinyPng, { filename: 'poster.png', contentType: 'image/png' });
    expect(staffUpload.status).toBe(403);

    const uploaded = await ownerAgent
      .post(`/api/v1/events/${eventId}/poster`)
      .attach('file', tinyPng, { filename: 'poster.png', contentType: 'image/png' });

    expect(uploaded.status).toBe(200);
    const posterUrl = uploaded.body.data.event.posterUrl as string;
    const slug = uploaded.body.data.event.slug as string;
    expect(posterUrl).toContain('/uploads/event-posters/');
    uploadedImageUrls.push(posterUrl);

    const publicDetail = await request(app).get(`/api/v1/public/events/${slug}`);
    expect(publicDetail.status).toBe(200);
    expect(publicDetail.body.data.event.posterUrl).toBe(posterUrl);

    const publicCatalog = await request(app).get('/api/v1/public/events');
    expect(publicCatalog.status).toBe(200);
    expect(publicCatalog.body.data.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: eventId, posterUrl })]),
    );

    const removed = await ownerAgent.delete(`/api/v1/events/${eventId}/poster`);
    expect(removed.status).toBe(200);
    expect(removed.body.data.event.posterUrl).toBeNull();
  });

  it('duplicates an event as a draft with sessions but without staff', async () => {
    const response = await ownerAgent.post(`/api/v1/events/${eventId}/duplicate`);

    expect(response.status).toBe(201);
    const duplicated = response.body.data.event;
    expect(duplicated).toMatchObject({
      name: 'EV Conference (Copy)',
      status: 'draft',
      timezone: 'Asia/Jakarta',
    });
    expect(duplicated.id).not.toBe(eventId);
    expect(duplicated.slug).not.toBe(
      (await ownerAgent.get(`/api/v1/events/${eventId}`)).body.data.event.slug,
    );
    expect(duplicated.sessions).toHaveLength(1);

    const staff = await ownerAgent.get(`/api/v1/events/${duplicated.id}/staff`);
    expect(staff.status).toBe(200);
    expect(staff.body.data.items).toHaveLength(0);
  });

  it('updates visibility to unlisted and hides it from the catalog', async () => {
    const update = await ownerAgent
      .patch(`/api/v1/events/${eventId}`)
      .send({ visibility: 'unlisted' });
    expect(update.status).toBe(200);

    const catalog = await request(app).get('/api/v1/public/events');
    expect(catalog.body.data.items).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ id: eventId })]),
    );

    const direct = await request(app).get(`/api/v1/public/events/${update.body.data.event.slug}`);
    expect(direct.status).toBe(200);

    const privateUpdate = await ownerAgent
      .patch(`/api/v1/events/${eventId}`)
      .send({ visibility: 'private' });
    expect(privateUpdate.status).toBe(200);

    const privateDirect = await request(app).get(
      `/api/v1/public/events/${privateUpdate.body.data.event.slug}`,
    );
    expect(privateDirect.status).toBe(404);
  });

  it('archives a session and supports custom fields', async () => {
    const archive = await ownerAgent.post(
      `/api/v1/events/${eventId}/sessions/${sessionId}/archive`,
    );
    expect(archive.status).toBe(200);
    expect(archive.body.data.session.status).toBe('archived');

    const field = await ownerAgent.post(`/api/v1/events/${eventId}/custom-fields`).send({
      label: 'Ukuran Kaos',
      fieldKey: 'shirt_size',
      fieldType: 'select',
      options: ['S', 'M', 'L'],
      isRequired: true,
    });

    expect(field.status).toBe(201);
    expect(field.body.data.field).toMatchObject({
      fieldKey: 'shirt_size',
      isRequired: true,
    });

    const fields = await ownerAgent.get(`/api/v1/events/${eventId}/custom-fields`);
    expect(fields.status).toBe(200);
    expect(fields.body.data.items).toHaveLength(1);
  });

  it('cancels and archives the event', async () => {
    const cancel = await ownerAgent
      .post(`/api/v1/events/${eventId}/cancel`)
      .send({ reason: 'Uji coba pembatalan' });
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.event.status).toBe('cancelled');

    const archive = await ownerAgent.post(`/api/v1/events/${eventId}/archive`);
    expect(archive.status).toBe(200);
    expect(archive.body.data.event.status).toBe('archived');
  });

  it('transitions scheduled event statuses idempotently', async () => {
    expect(organizationId).toBeTruthy();
    expect(ownerUserId).toBeTruthy();

    const inserted = await db
      .insert(events)
      .values({
        organizationId: organizationId!,
        name: 'Status Job Event',
        slug: `status-job-${suffix}`,
        locationType: 'online',
        onlineUrl: 'https://example.com/status-job',
        timezone: 'UTC',
        startsAt: new Date(Date.now() - 60_000),
        endsAt: new Date(Date.now() + 3_600_000),
        registrationType: 'closed',
        registrationApprovalMode: 'auto_confirm',
        visibility: 'private',
        status: 'published',
        eventCode: `JOB${Date.now().toString(36).toUpperCase()}`,
        createdBy: ownerUserId!,
      })
      .returning();

    const jobEvent = inserted[0];
    expect(jobEvent).toBeTruthy();

    await runEventStatusTransitions();

    const ongoing = await db
      .select({ status: events.status })
      .from(events)
      .where(eq(events.id, jobEvent!.id))
      .limit(1);
    expect(ongoing[0]?.status).toBe('ongoing');

    await db
      .update(events)
      .set({ endsAt: new Date(Date.now() - 60_000) })
      .where(eq(events.id, jobEvent!.id));

    await runEventStatusTransitions();

    const completed = await db
      .select({ status: events.status })
      .from(events)
      .where(eq(events.id, jobEvent!.id))
      .limit(1);
    expect(completed[0]?.status).toBe('completed');
  });
});
