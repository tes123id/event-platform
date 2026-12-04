import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { db, pool } from '../src/db/client';
import { auditLogs, organizations, participants, registrations, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const ownerEmail = `search-owner-${suffix}@example.com`;
const outsiderEmail = `search-outsider-${suffix}@example.com`;
const adminEmail = `search-admin-${suffix}@example.com`;
const ownerAgent = request.agent(app);
const outsiderAgent = request.agent(app);
const adminAgent = request.agent(app);

let organizationId: string | undefined;
let eventId: string | undefined;
let ownerId: string | undefined;
let outsiderId: string | undefined;
let adminId: string | undefined;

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
        name: `Search Owner ${suffix}`,
        email: ownerEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
        canCreateOrganization: true,
      },
      {
        name: `Search Outsider ${suffix}`,
        email: outsiderEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
      },
      {
        name: `Search Admin ${suffix}`,
        email: adminEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
        isSuperAdmin: true,
      },
    ])
    .returning({ id: users.id, email: users.email });

  ownerId = createdUsers.find((row) => row.email === ownerEmail)?.id;
  outsiderId = createdUsers.find((row) => row.email === outsiderEmail)?.id;
  adminId = createdUsers.find((row) => row.email === adminEmail)?.id;

  await login(ownerAgent, ownerEmail);
  await login(outsiderAgent, outsiderEmail);
  await login(adminAgent, adminEmail);

  const organization = await ownerAgent.post('/api/v1/organizations').send({
    name: `Search Organization ${suffix}`,
  });
  expect(organization.status).toBe(201);
  organizationId = organization.body.data.organization.id;

  const event = await ownerAgent.post(`/api/v1/organizations/${organizationId}/events`).send({
    name: `Search Event ${suffix}`,
    locationType: 'online',
    timezone: 'Asia/Jakarta',
    startsAt: new Date(Date.now() + 86_400_000).toISOString(),
    endsAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
    registrationType: 'closed',
    registrationApprovalMode: 'auto_confirm',
    visibility: 'private',
  });
  expect(event.status).toBe(201);
  eventId = event.body.data.event.id;

  const participantRows = await db
    .insert(participants)
    .values({
      organizationId: organizationId!,
      name: `Search Participant ${suffix}`,
      email: `participant-${suffix}@example.com`,
      createdBy: ownerId!,
    })
    .returning({ id: participants.id });

  await db.insert(registrations).values({
    eventId: eventId!,
    participantId: participantRows[0]!.id,
    registrationNumber: `SEARCH-${suffix}`,
    source: 'manual',
    status: 'confirmed',
    confirmedAt: new Date(),
    createdBy: ownerId!,
  });
});

afterAll(async () => {
  if (organizationId) {
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, organizationId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
  }

  for (const id of [ownerId, outsiderId, adminId]) {
    if (id) {
      await db.delete(users).where(eq(users.id, id));
    }
  }

  await pool.end();
});

describe('global search', () => {
  it('finds organizations, events, and participants for a member', async () => {
    const response = await ownerAgent.get(
      `/api/v1/search?q=${encodeURIComponent(`Search Event ${suffix}`)}`,
    );

    expect(response.status).toBe(200);
    expect(response.body.data.events).toEqual([
      expect.objectContaining({
        id: eventId,
        name: `Search Event ${suffix}`,
        organizationName: `Search Organization ${suffix}`,
      }),
    ]);
    expect(response.body.data.organizations).toHaveLength(0);
    expect(response.body.data.participants).toHaveLength(0);

    const organizationSearch = await ownerAgent.get(
      `/api/v1/search?q=${encodeURIComponent(`Search Organization ${suffix}`)}`,
    );
    expect(organizationSearch.status).toBe(200);
    expect(organizationSearch.body.data.organizations).toEqual([
      expect.objectContaining({ id: organizationId }),
    ]);

    const participantSearch = await ownerAgent.get(
      `/api/v1/search?q=${encodeURIComponent(`Search Participant ${suffix}`)}`,
    );
    expect(participantSearch.status).toBe(200);
    expect(participantSearch.body.data.participants).toEqual([
      expect.objectContaining({
        participantName: `Search Participant ${suffix}`,
        eventId,
      }),
    ]);
  });

  it('does not leak another tenant data', async () => {
    const response = await outsiderAgent.get(
      `/api/v1/search?q=${encodeURIComponent(`Search Event ${suffix}`)}`,
    );

    expect(response.status).toBe(200);
    expect(response.body.data.organizations).toEqual([]);
    expect(response.body.data.events).toEqual([]);
    expect(response.body.data.participants).toEqual([]);
  });

  it('lets super admin search users', async () => {
    const response = await adminAgent.get(
      `/api/v1/search?q=${encodeURIComponent(`Search Admin ${suffix}`)}`,
    );

    expect(response.status).toBe(200);
    expect(response.body.data.users).toEqual([
      expect.objectContaining({ id: adminId, email: adminEmail }),
    ]);
  });

  it('rejects queries shorter than two characters', async () => {
    const response = await ownerAgent.get('/api/v1/search?q=a');
    expect(response.status).toBe(422);
  });
});
