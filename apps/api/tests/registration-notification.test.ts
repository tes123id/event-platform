import { inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { db, pool } from '../src/db/client';
import { users } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const adminOneEmail = `registration-admin-one-${suffix}@example.com`;
const adminTwoEmail = `registration-admin-two-${suffix}@example.com`;
const newUserEmail = `registration-new-user-${suffix}@example.com`;

const adminOneAgent = request.agent(app);
const adminTwoAgent = request.agent(app);

let adminIds: string[] = [];
let registeredUserId: string | undefined;

async function login(agent: ReturnType<typeof request.agent>, email: string): Promise<void> {
  const response = await agent.post('/api/v1/auth/login').send({ email, password });
  expect(response.status).toBe(200);
}

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const created = await db
    .insert(users)
    .values([
      {
        name: 'Registration Super Admin One',
        email: adminOneEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
        isSuperAdmin: true,
      },
      {
        name: 'Registration Super Admin Two',
        email: adminTwoEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
        isSuperAdmin: true,
      },
    ])
    .returning({ id: users.id });

  adminIds = created.map((row) => row.id);

  await login(adminOneAgent, adminOneEmail);
  await login(adminTwoAgent, adminTwoEmail);
});

afterAll(async () => {
  const ids = [...adminIds, ...(registeredUserId ? [registeredUserId] : [])];
  if (ids.length > 0) {
    await db.delete(users).where(inArray(users.id, ids));
  }
  await pool.end();
});

describe('new user registration notifications', () => {
  it('notifies every super admin when a new user registers', async () => {
    const response = await request(app).post('/api/v1/auth/register').send({
      name: 'New Registrant',
      email: newUserEmail,
      password,
      termsAccepted: true,
    });

    expect(response.status).toBe(201);
    registeredUserId = response.body.data.user.id;

    for (const agent of [adminOneAgent, adminTwoAgent]) {
      const notifications = await agent.get('/api/v1/notifications');
      expect(notifications.status).toBe(200);
      expect(notifications.body.data.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'user.registration.pending',
            title: 'Pendaftar baru menunggu moderasi',
            message: expect.stringContaining(newUserEmail),
            url: '/admin/users/moderation',
            readAt: null,
          }),
        ]),
      );
    }
  });
});
