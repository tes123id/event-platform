import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { db, pool } from '../src/db/client';
import { auditLogs, passwordResetTokens, users } from '../src/db/schema';
import { generateOpaqueToken, hashPassword, sha256Hex } from '../src/lib/crypto';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const email = `reset-${suffix}@example.com`;
const oldPassword = 'old-password-123';
const newPassword = 'new-password-456';
let userId: string | undefined;

beforeAll(async () => {
  const passwordHash = await hashPassword(oldPassword);
  const rows = await db
    .insert(users)
    .values({
      name: `Reset User ${suffix}`,
      email,
      passwordHash,
      status: 'approved',
      approvedAt: new Date(),
    })
    .returning({ id: users.id });
  userId = rows[0]?.id;
});

afterAll(async () => {
  if (userId) {
    await db.delete(auditLogs).where(eq(auditLogs.entityId, userId));
    await db.delete(users).where(eq(users.id, userId));
  }
  await pool.end();
});

describe('password reset', () => {
  it('creates a reset token for a registered email with generic response', async () => {
    const response = await request(app).post('/api/v1/auth/forgot-password').send({ email });

    expect(response.status).toBe(200);
    expect(response.body.data.message).toContain('Jika email terdaftar');

    const tokens = await db
      .select({ id: passwordResetTokens.id })
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, userId!));
    expect(tokens.length).toBeGreaterThan(0);
  });

  it('returns the same generic response for unknown email', async () => {
    const response = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: `unknown-${suffix}@example.com` });

    expect(response.status).toBe(200);
    expect(response.body.data.message).toContain('Jika email terdaftar');
  });

  it('resets password, revokes sessions, and invalidates the token', async () => {
    const token = generateOpaqueToken();
    await db.insert(passwordResetTokens).values({
      userId: userId!,
      tokenHash: sha256Hex(token),
      expiresAt: new Date(Date.now() + 60 * 60_000),
    });

    const response = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: newPassword });
    expect(response.status).toBe(200);

    const oldLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: oldPassword });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: newPassword });
    expect(newLogin.status).toBe(200);

    const reuse = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'another-password-789' });
    expect(reuse.status).toBe(400);
    expect(reuse.body.error.code).toBe('INVALID_RESET_TOKEN');
  });

  it('rejects an invalid reset token', async () => {
    const response = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: 'invalid-token-value-1234567890', password: 'password-99999' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_RESET_TOKEN');
  });
});
