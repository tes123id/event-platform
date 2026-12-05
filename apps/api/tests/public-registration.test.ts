import { and, asc, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { db, pool } from '../src/db/client';
import { auditLogs, organizations, participants, registrations, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const ownerEmail = `pub-owner-${suffix}@example.com`;
const ownerAgent = request.agent(app);

let organizationId: string | undefined;
let userId: string | undefined;
let openEventId: string | undefined;
let openEventSlug: string | undefined;
let manualEventSlug: string | undefined;
let capacityEventSlug: string | undefined;
let capacityEventId: string | undefined;
let rsvpEventId: string | undefined;
let rsvpEventSlug: string | undefined;
let rsvpSessionId: string | undefined;
let shirtFieldId: string | undefined;

async function login() {
  const response = await ownerAgent
    .post('/api/v1/auth/login')
    .send({ email: ownerEmail, password });
  expect(response.status).toBe(200);
}

async function createPublishedEvent(input: {
  name: string;
  capacity?: number | null;
  approvalMode?: 'auto_confirm' | 'manual_approval';
  sessionRsvpEnabled?: boolean;
  sessionCapacity?: number;
}): Promise<{ id: string; slug: string; sessionId: string }> {
  const event = await ownerAgent.post(`/api/v1/organizations/${organizationId}/events`).send({
    name: input.name,
    locationType: 'physical',
    locationName: 'Aula PUB',
    timezone: 'Asia/Jakarta',
    startsAt: '2027-10-01T02:00:00.000Z',
    endsAt: '2027-10-01T08:00:00.000Z',
    capacity: input.capacity ?? 100,
    registrationType: 'open',
    registrationApprovalMode: input.approvalMode ?? 'auto_confirm',
    sessionRsvpEnabled: input.sessionRsvpEnabled ?? false,
    visibility: 'public',
  });

  expect(event.status).toBe(201);
  const eventId = event.body.data.event.id as string;

  const session = await ownerAgent.post(`/api/v1/events/${eventId}/sessions`).send({
    name: 'Sesi PUB',
    startsAt: '2027-10-01T02:30:00.000Z',
    endsAt: '2027-10-01T04:00:00.000Z',
    capacity: input.sessionCapacity ?? null,
  });
  expect(session.status).toBe(201);

  const sessionId = session.body.data.session.id as string;

  const publish = await ownerAgent.post(`/api/v1/events/${eventId}/publish`);
  expect(publish.status).toBe(200);

  return {
    id: eventId,
    slug: publish.body.data.event.slug as string,
    sessionId,
  };
}

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const created = await db
    .insert(users)
    .values({
      name: 'PUB Owner',
      email: ownerEmail,
      passwordHash,
      status: 'approved',
      approvedAt: new Date(),
      canCreateOrganization: true,
    })
    .returning();
  userId = created[0]?.id;
  await login();

  const organization = await ownerAgent.post('/api/v1/organizations').send({
    name: 'PUB Public Registration Organization',
  });
  expect(organization.status).toBe(201);
  organizationId = organization.body.data.organization.id;

  const openEvent = await createPublishedEvent({
    name: 'PUB Open Event',
    capacity: 100,
  });
  openEventId = openEvent.id;
  openEventSlug = openEvent.slug;

  const field = await ownerAgent.post(`/api/v1/events/${openEventId}/custom-fields`).send({
    label: 'Ukuran Kaos',
    fieldKey: 'shirt_size',
    fieldType: 'select',
    options: ['S', 'M', 'L'],
    isRequired: true,
  });
  expect(field.status).toBe(201);
  shirtFieldId = field.body.data.field.id;

  const manualEvent = await createPublishedEvent({
    name: 'PUB Manual Approval Event',
    capacity: 50,
    approvalMode: 'manual_approval',
  });
  manualEventSlug = manualEvent.slug;

  const capacityEvent = await createPublishedEvent({
    name: 'PUB Capacity Event',
    capacity: 2,
  });
  capacityEventSlug = capacityEvent.slug;
  capacityEventId = capacityEvent.id;

  const rsvpEvent = await createPublishedEvent({
    name: 'PUB Session RSVP Event',
    capacity: 10,
    sessionRsvpEnabled: true,
    sessionCapacity: 1,
  });
  rsvpEventId = rsvpEvent.id;
  rsvpEventSlug = rsvpEvent.slug;
  rsvpSessionId = rsvpEvent.sessionId;
});

afterAll(async () => {
  if (organizationId) {
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, organizationId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
  }
  if (userId) {
    await db.delete(users).where(eq(users.id, userId));
  }
  await pool.end();
});

describe('public open registration', () => {
  it('returns a public registration form with custom fields', async () => {
    const response = await request(app).get(
      `/api/v1/public/events/${openEventSlug}/registration-form`,
    );

    expect(response.status).toBe(200);
    expect(response.body.data.form.registration.open).toBe(true);
    expect(response.body.data.form.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ fieldKey: 'shirt_size', isRequired: true }),
      ]),
    );
  });

  it('validates required custom fields and consent', async () => {
    const missingAnswer = await request(app)
      .post(`/api/v1/public/events/${openEventSlug}/register`)
      .send({
        name: 'Tanpa Kaos',
        email: `no-shirt-${suffix}@example.com`,
        consentAccepted: true,
      });
    expect(missingAnswer.status).toBe(422);

    const missingConsent = await request(app)
      .post(`/api/v1/public/events/${openEventSlug}/register`)
      .send({
        name: 'Tanpa Consent',
        email: `no-consent-${suffix}@example.com`,
        answers: [{ customFieldId: shirtFieldId, value: 'M' }],
        consentAccepted: false,
      });
    expect(missingConsent.status).toBe(422);
  });

  it('registers publicly, issues QR, and supports status lookup', async () => {
    const email = `public-${suffix}@example.com`;
    const response = await request(app)
      .post(`/api/v1/public/events/${openEventSlug}/register`)
      .send({
        name: 'Peserta Publik',
        email,
        phone: '081300000001',
        institution: 'Institusi Publik',
        answers: [{ customFieldId: shirtFieldId, value: 'L' }],
        consentAccepted: true,
      });

    expect(response.status).toBe(201);
    expect(response.body.data.registration).toMatchObject({
      status: 'confirmed',
      message: expect.stringContaining('berhasil'),
    });
    expect(response.body.data.registration.ticketUrl).toContain('/q/');

    const duplicate = await request(app)
      .post(`/api/v1/public/events/${openEventSlug}/register`)
      .send({
        name: 'Duplikat Publik',
        email,
        phone: '081300000001',
        answers: [{ customFieldId: shirtFieldId, value: 'M' }],
        consentAccepted: true,
      });
    expect(duplicate.status).toBe(409);

    const lookup = await request(app).post('/api/v1/public/registrations/lookup').send({
      registrationNumber: response.body.data.registration.registrationNumber,
      contact: email,
    });
    expect(lookup.status).toBe(200);
    expect(lookup.body.data.registration).toMatchObject({
      status: 'confirmed',
      ticketUrl: expect.stringContaining('/q/'),
    });

    const wrongContact = await request(app).post('/api/v1/public/registrations/lookup').send({
      registrationNumber: response.body.data.registration.registrationNumber,
      contact: 'wrong@example.com',
    });
    expect(wrongContact.status).toBe(404);
  });

  it('creates a pending registration when manual approval is enabled', async () => {
    const response = await request(app)
      .post(`/api/v1/public/events/${manualEventSlug}/register`)
      .send({
        name: 'Peserta Manual Approval',
        email: `pending-public-${suffix}@example.com`,
        phone: '081300000002',
        consentAccepted: true,
      });

    expect(response.status).toBe(201);
    expect(response.body.data.registration.status).toBe('pending');
    expect(response.body.data.registration.ticketUrl).toBeNull();

    const lookup = await request(app)
      .post('/api/v1/public/registrations/lookup')
      .send({
        registrationNumber: response.body.data.registration.registrationNumber,
        contact: `pending-public-${suffix}@example.com`,
      });
    expect(lookup.status).toBe(200);
    expect(lookup.body.data.registration.status).toBe('pending');
    expect(lookup.body.data.registration.ticketUrl).toBeNull();
  });

  it('does not exceed capacity and puts the rest on the waitlist', async () => {
    const requests = Array.from({ length: 6 }, (_, index) =>
      request(app)
        .post(`/api/v1/public/events/${capacityEventSlug}/register`)
        .send({
          name: `Capacity ${index}`,
          email: `capacity-${index}-${suffix}@example.com`,
          phone: `08131111${String(index).padStart(4, '0')}`,
          consentAccepted: true,
        }),
    );

    const responses = await Promise.all(requests);
    const accepted = responses.filter((response) => response.status === 201);
    const statuses = accepted.map((response) => response.body.data.registration.status);

    expect(accepted).toHaveLength(6);
    expect(statuses.filter((status) => status === 'confirmed')).toHaveLength(2);
    expect(statuses.filter((status) => status === 'waitlisted')).toHaveLength(4);
    expect(
      accepted
        .filter((response) => response.body.data.registration.status === 'waitlisted')
        .every((response) => response.body.data.registration.ticketUrl === null),
    ).toBe(true);
  });

  it('promotes the earliest waitlisted registration when capacity frees', async () => {
    expect(capacityEventId).toBeTruthy();

    const confirmedRows = await db
      .select({ id: registrations.id })
      .from(registrations)
      .where(
        and(eq(registrations.eventId, capacityEventId!), eq(registrations.status, 'confirmed')),
      )
      .limit(1);
    const waitingRows = await db
      .select({ id: registrations.id })
      .from(registrations)
      .where(
        and(eq(registrations.eventId, capacityEventId!), eq(registrations.status, 'waitlisted')),
      )
      .orderBy(asc(registrations.registeredAt))
      .limit(1);

    expect(confirmedRows[0]?.id).toBeTruthy();
    expect(waitingRows[0]?.id).toBeTruthy();

    const cancel = await ownerAgent
      .post(`/api/v1/events/${capacityEventId}/registrations/${confirmedRows[0]!.id}/cancel`)
      .send({ reason: 'Membebaskan slot untuk pengujian waitlist' });
    expect(cancel.status).toBe(200);

    const promoted = await ownerAgent.get(
      `/api/v1/events/${capacityEventId}/registrations/${waitingRows[0]!.id}`,
    );
    expect(promoted.status).toBe(200);
    expect(promoted.body.data.registration).toMatchObject({
      status: 'confirmed',
      qrActive: true,
    });
  });

  it('returns enabled RSVP sessions on the public registration form', async () => {
    const response = await request(app).get(
      `/api/v1/public/events/${rsvpEventSlug}/registration-form`,
    );

    expect(response.status).toBe(200);
    expect(response.body.data.form.sessionRsvpEnabled).toBe(true);
    expect(response.body.data.form.sessions).toEqual([
      expect.objectContaining({
        id: rsvpSessionId,
        capacity: 1,
        rsvpCount: 0,
      }),
    ]);
  });

  it('reserves a session RSVP and enforces session capacity', async () => {
    const first = await request(app)
      .post(`/api/v1/public/events/${rsvpEventSlug}/register`)
      .send({
        name: 'RSVP Satu',
        email: `rsvp-one-${suffix}@example.com`,
        consentAccepted: true,
        sessionIds: [rsvpSessionId],
      });

    expect(first.status).toBe(201);
    expect(first.body.data.registration.status).toBe('confirmed');

    const formAfter = await request(app).get(
      `/api/v1/public/events/${rsvpEventSlug}/registration-form`,
    );
    expect(formAfter.body.data.form.sessions[0].rsvpCount).toBe(1);

    const second = await request(app)
      .post(`/api/v1/public/events/${rsvpEventSlug}/register`)
      .send({
        name: 'RSVP Dua',
        email: `rsvp-two-${suffix}@example.com`,
        consentAccepted: true,
        sessionIds: [rsvpSessionId],
      });

    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('SESSION_FULL');
  });

  it('releases the session RSVP when registration is cancelled', async () => {
    const registrationRows = await db
      .select({ id: registrations.id })
      .from(registrations)
      .innerJoin(participants, eq(registrations.participantId, participants.id))
      .where(eq(participants.email, `rsvp-one-${suffix}@example.com`))
      .limit(1);
    expect(registrationRows[0]?.id).toBeTruthy();

    const cancel = await ownerAgent
      .post(`/api/v1/events/${rsvpEventId}/registrations/${registrationRows[0]!.id}/cancel`)
      .send({ reason: 'Membebaskan RSVP sesi' });
    expect(cancel.status).toBe(200);

    const retry = await request(app)
      .post(`/api/v1/public/events/${rsvpEventSlug}/register`)
      .send({
        name: 'RSVP Dua',
        email: `rsvp-two-${suffix}@example.com`,
        consentAccepted: true,
        sessionIds: [rsvpSessionId],
      });

    expect(retry.status).toBe(201);
  });
});
