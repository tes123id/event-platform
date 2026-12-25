import { count, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { env } from '../src/config/env';
import { db, pool } from '../src/db/client';
import { auditLogs, authSessions, users } from '../src/db/schema';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const userEmail = `phase1-${suffix}@example.com`;
const userPassword = 'password-12345';
const newUserPassword = 'new-password-12345';

const userAgent = request.agent(app);
const adminAgent = request.agent(app);
let userId: string | undefined;

const hasSuperAdmin = Boolean(env.SUPER_ADMIN_EMAIL && env.SUPER_ADMIN_PASSWORD);

afterAll(async () => {
  if (userId) {
    await db.delete(auditLogs).where(eq(auditLogs.entityId, userId));
    await db.delete(users).where(eq(users.id, userId));
  }
  await pool.end();
});

describe('auth and moderation', () => {
  it('rejects invalid credentials', async () => {
    const response = await request(app).post('/api/v1/auth/login').send({
      email: 'tidak-ada@example.com',
      password: 'password-salah',
    });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects mutation requests from an untrusted origin', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', 'https://evil.example')
      .send({
        email: userEmail,
        password: userPassword,
      });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('CSRF_ORIGIN_MISMATCH');
  });

  it('allows native client mutations without browser Origin headers', async () => {
    const response = await request(app).post('/api/v1/auth/login').send({
      email: userEmail,
      password: userPassword,
    });

    expect(response.status).toBe(401);
    expect(response.body.error.code).not.toBe('CSRF_ORIGIN_MISMATCH');
  });

  it('rejects cross-site browser requests even without an Origin header', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({
        email: userEmail,
        password: userPassword,
      });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('CSRF_ORIGIN_MISMATCH');
  });

  it('registers a pending account and sets a session cookie', async () => {
    const response = await userAgent.post('/api/v1/auth/register').send({
      name: 'Test Phase One',
      email: userEmail,
      password: userPassword,
      termsAccepted: true,
    });

    expect(response.status).toBe(201);
    expect(response.body.data.user).toMatchObject({
      email: userEmail,
      status: 'pending',
      isSuperAdmin: false,
    });
    expect(response.headers['set-cookie']?.[0]).toContain('emp_session=');

    userId = response.body.data.user.id;
  });

  it('rejects a duplicate email', async () => {
    const response = await userAgent.post('/api/v1/auth/register').send({
      name: 'Duplicate User',
      email: userEmail,
      password: userPassword,
      termsAccepted: true,
    });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('returns the pending user from /auth/me', async () => {
    const response = await userAgent.get('/api/v1/auth/me');

    expect(response.status).toBe(200);
    expect(response.body.data.user.status).toBe('pending');
  });

  it('blocks a non-admin from admin endpoints', async () => {
    const response = await userAgent.get('/api/v1/admin/users');

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it.skipIf(!hasSuperAdmin)('lets a super admin log in and see the pending queue', async () => {
    const login = await adminAgent.post('/api/v1/auth/login').send({
      email: env.SUPER_ADMIN_EMAIL,
      password: env.SUPER_ADMIN_PASSWORD,
    });

    expect(login.status).toBe(200);
    expect(login.body.data.user.isSuperAdmin).toBe(true);

    const queue = await adminAgent.get('/api/v1/admin/users?status=pending&limit=50');

    expect(queue.status).toBe(200);
    expect(queue.body.data.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ email: userEmail, status: 'pending' })]),
    );
  });

  it.skipIf(!hasSuperAdmin)('approves the pending account and records an audit log', async () => {
    expect(userId).toBeTruthy();

    const response = await adminAgent.post(`/api/v1/admin/users/${userId}/approve`);

    expect(response.status).toBe(200);
    expect(response.body.data.user.status).toBe('approved');

    const me = await userAgent.get('/api/v1/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data.user.status).toBe('approved');

    const auditRows = await db
      .select({ count: count() })
      .from(auditLogs)
      .where(eq(auditLogs.entityId, userId!));

    expect(Number(auditRows[0]?.count ?? 0)).toBeGreaterThan(0);
  });

  it.skipIf(!hasSuperAdmin)('changes the password and revokes other sessions', async () => {
    const otherAgent = request.agent(app);
    const otherLogin = await otherAgent.post('/api/v1/auth/login').send({
      email: userEmail,
      password: userPassword,
    });
    expect(otherLogin.status).toBe(200);

    const wrongCurrent = await userAgent.post('/api/v1/auth/change-password').send({
      currentPassword: 'password-salah',
      newPassword: newUserPassword,
    });
    expect(wrongCurrent.status).toBe(400);
    expect(wrongCurrent.body.error.code).toBe('INVALID_CURRENT_PASSWORD');

    const change = await userAgent.post('/api/v1/auth/change-password').send({
      currentPassword: userPassword,
      newPassword: newUserPassword,
    });
    expect(change.status).toBe(200);

    const currentSession = await userAgent.get('/api/v1/auth/me');
    expect(currentSession.body.data.user).not.toBeNull();

    const otherSession = await otherAgent.get('/api/v1/auth/me');
    expect(otherSession.body.data.user).toBeNull();

    const oldLogin = await request(app).post('/api/v1/auth/login').send({
      email: userEmail,
      password: userPassword,
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app).post('/api/v1/auth/login').send({
      email: userEmail,
      password: newUserPassword,
    });
    expect(newLogin.status).toBe(200);
  });

  it.skipIf(!hasSuperAdmin)(
    'suspends an approved account, revokes sessions, and records reason',
    async () => {
      expect(userId).toBeTruthy();

      const response = await adminAgent
        .post(`/api/v1/admin/users/${userId}/suspend`)
        .send({ reason: 'Uji coba moderasi otomatis' });

      expect(response.status).toBe(200);
      expect(response.body.data.user).toMatchObject({
        status: 'suspended',
        suspensionReason: 'Uji coba moderasi otomatis',
      });

      const me = await userAgent.get('/api/v1/auth/me');
      expect(me.status).toBe(200);
      expect(me.body.data.user).toBeNull();

      const login = await request(app).post('/api/v1/auth/login').send({
        email: userEmail,
        password: newUserPassword,
      });

      expect(login.status).toBe(200);
      expect(login.body.data.user.status).toBe('suspended');
    },
  );

  it('logs out and invalidates the session', async () => {
    const logout = await userAgent.post('/api/v1/auth/logout');
    expect(logout.status).toBe(200);

    const me = await userAgent.get('/api/v1/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data.user).toBeNull();
  });

  it('revokes a session after the idle timeout', async () => {
    expect(userId).toBeTruthy();
    const idleAgent = request.agent(app);
    const login = await idleAgent
      .post('/api/v1/auth/login')
      .send({ email: userEmail, password: hasSuperAdmin ? newUserPassword : userPassword });
    expect(login.status).toBe(200);

    await db
      .update(authSessions)
      .set({ lastUsedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000) })
      .where(eq(authSessions.userId, userId!));

    const me = await idleAgent.get('/api/v1/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data.user).toBeNull();
  });
});
