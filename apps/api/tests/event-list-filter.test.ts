import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { db, pool } from '../src/db/client';
import { auditLogs, events, organizations, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const email = `event-filter-${suffix}@example.com`;
const agent = request.agent(app);
let ownerId: string | undefined;
let organizationId: string | undefined;

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const created = await db
    .insert(users)
    .values({
      name: 'Event Filter Owner',
      email,
      passwordHash,
      status: 'approved',
      approvedAt: new Date(),
      canCreateOrganization: true,
    })
    .returning({ id: users.id });
  ownerId = created[0]?.id;

  await agent.post('/api/v1/auth/login').send({ email, password }).expect(200);

  const organization = await agent.post('/api/v1/organizations').send({
    name: `Event Filter Org ${suffix}`,
  });
  organizationId = organization.body.data.organization.id;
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

describe('event list status filter', () => {
  it('treats active as all statuses except archived, cancelled, and completed', async () => {
    const statuses = [
      'draft',
      'published',
      'ongoing',
      'archived',
      'cancelled',
      'completed',
    ] as const;
    const createdIds: string[] = [];

    for (const [index, status] of statuses.entries()) {
      const response = await agent.post(`/api/v1/organizations/${organizationId}/events`).send({
        name: `Filter Event ${status} ${index}`,
        locationType: 'online',
        onlineUrl: 'https://example.com/filter',
        timezone: 'Asia/Jakarta',
        startsAt: new Date(Date.now() + (index + 1) * 86_400_000).toISOString(),
        endsAt: new Date(Date.now() + (index + 1) * 86_400_000 + 3_600_000).toISOString(),
        registrationType: 'closed',
        registrationApprovalMode: 'auto_confirm',
        visibility: 'private',
      });
      expect(response.status).toBe(201);
      const eventId = response.body.data.event.id as string;
      createdIds.push(eventId);
      await db.update(events).set({ status }).where(eq(events.id, eventId));
    }

    const all = await agent.get(`/api/v1/organizations/${organizationId}/events?limit=100`);
    expect(all.body.meta.total).toBe(6);

    const active = await agent.get(
      `/api/v1/organizations/${organizationId}/events?status=active&limit=100`,
    );
    expect(active.body.meta.total).toBe(3);
    expect(active.body.data.items.map((event: { status: string }) => event.status).sort()).toEqual([
      'draft',
      'ongoing',
      'published',
    ]);

    expect(createdIds).toHaveLength(6);
  });
});
