import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { db, pool } from '../src/db/client';
import { auditLogs, organizations, participants, registrations, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const ownerEmail = `merge-owner-${suffix}@example.com`;
const ownerAgent = request.agent(app);

let userId: string | undefined;
let organizationId: string | undefined;
let firstEventId: string | undefined;
let secondEventId: string | undefined;
let sourceParticipantId: string | undefined;
let targetParticipantId: string | undefined;

async function login() {
  const response = await ownerAgent
    .post('/api/v1/auth/login')
    .send({ email: ownerEmail, password });
  expect(response.status).toBe(200);
}

async function createEvent(name: string): Promise<string> {
  const response = await ownerAgent.post(`/api/v1/organizations/${organizationId}/events`).send({
    name,
    locationType: 'online',
    onlineUrl: 'https://example.com/merge',
    timezone: 'Asia/Jakarta',
    startsAt: new Date(Date.now() + 86_400_000).toISOString(),
    endsAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
    registrationType: 'closed',
    registrationApprovalMode: 'auto_confirm',
    visibility: 'private',
  });

  expect(response.status).toBe(201);
  return response.body.data.event.id as string;
}

async function createParticipant(eventId: string, name: string, email: string): Promise<string> {
  const response = await ownerAgent
    .post(`/api/v1/events/${eventId}/participants`)
    .send({ name, email, status: 'confirmed' });

  expect(response.status).toBe(201);
  return response.body.data.registration.participantId as string;
}

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const created = await db
    .insert(users)
    .values({
      name: 'Merge Owner',
      email: ownerEmail,
      passwordHash,
      status: 'approved',
      approvedAt: new Date(),
      canCreateOrganization: true,
    })
    .returning({ id: users.id });
  userId = created[0]?.id;
  expect(userId).toBeTruthy();
  await login();

  const organization = await ownerAgent.post('/api/v1/organizations').send({
    name: `Merge Org ${suffix}`,
  });
  expect(organization.status).toBe(201);
  organizationId = organization.body.data.organization.id;

  firstEventId = await createEvent(`Merge Event A ${suffix}`);
  secondEventId = await createEvent(`Merge Event B ${suffix}`);

  sourceParticipantId = await createParticipant(
    firstEventId,
    'Peserta Sumber',
    `source-${suffix}@example.com`,
  );
  targetParticipantId = await createParticipant(
    secondEventId,
    'Peserta Tujuan',
    `target-${suffix}@example.com`,
  );
});

afterAll(async () => {
  if (organizationId) {
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, organizationId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
  }
  if (userId) {
    await db.delete(auditLogs).where(eq(auditLogs.entityId, userId));
    await db.delete(users).where(eq(users.id, userId));
  }
  await pool.end();
});

describe('participant directory and manual merge', () => {
  it('lists organization participants across events', async () => {
    const response = await ownerAgent.get(
      `/api/v1/organizations/${organizationId}/participants?search=${encodeURIComponent('Peserta')}`,
    );

    expect(response.status).toBe(200);
    expect(response.body.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: sourceParticipantId,
          name: 'Peserta Sumber',
          registrationCount: 1,
        }),
        expect.objectContaining({
          id: targetParticipantId,
          name: 'Peserta Tujuan',
          registrationCount: 1,
        }),
      ]),
    );
  });

  it('merges participants without overlapping event registrations', async () => {
    const response = await ownerAgent
      .post(`/api/v1/organizations/${organizationId}/participants/merge`)
      .send({
        sourceParticipantId,
        targetParticipantId,
      });

    expect(response.status).toBe(200);
    expect(response.body.data.movedRegistrations).toBe(1);

    const target = await db
      .select()
      .from(participants)
      .where(eq(participants.id, targetParticipantId!))
      .limit(1);
    expect(target).toHaveLength(1);

    const source = await db
      .select()
      .from(participants)
      .where(eq(participants.id, sourceParticipantId!))
      .limit(1);
    expect(source).toHaveLength(0);

    const moved = await db
      .select({ eventId: registrations.eventId })
      .from(registrations)
      .where(eq(registrations.participantId, targetParticipantId!));
    expect(moved.map((row) => row.eventId).sort()).toEqual([firstEventId!, secondEventId!].sort());

    const audit = await db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.organizationId, organizationId!),
          eq(auditLogs.action, 'participant.merge'),
        ),
      );
    expect(audit.length).toBeGreaterThan(0);
  });

  it('rejects merging participants with registrations in the same event', async () => {
    const left = await createParticipant(
      firstEventId!,
      'Duplikat Kiri',
      `left-${suffix}@example.com`,
    );
    const right = await createParticipant(
      firstEventId!,
      'Duplikat Kanan',
      `right-${suffix}@example.com`,
    );

    const response = await ownerAgent
      .post(`/api/v1/organizations/${organizationId}/participants/merge`)
      .send({ sourceParticipantId: left, targetParticipantId: right });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('PARTICIPANT_MERGE_CONFLICT');
  });
});
