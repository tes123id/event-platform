import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { db, pool } from '../src/db/client';
import { auditLogs, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';
import { generateTotpSecret, totpCode, verifyTotp } from '../src/lib/totp';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const email = `two-factor-${suffix}@example.com`;
const agent = request.agent(app);
let userId: string | undefined;
let challengeToken: string | undefined;
let secret: string | undefined;

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const rows = await db
    .insert(users)
    .values({
      name: 'Two Factor Admin',
      email,
      passwordHash,
      status: 'approved',
      approvedAt: new Date(),
      isSuperAdmin: true,
    })
    .returning({ id: users.id });
  userId = rows[0]?.id;
  expect(userId).toBeTruthy();
});

afterAll(async () => {
  if (userId) {
    await db.delete(auditLogs).where(eq(auditLogs.entityId, userId));
    await db.delete(users).where(eq(users.id, userId));
  }
  await pool.end();
});

describe('TOTP', () => {
  it('matches the RFC 6238 test vector', () => {
    const rfcSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    expect(totpCode(rfcSecret, 59_000, 8)).toBe('94287082');
  });

  it('verifies the current code and rejects a wrong code', () => {
    const generated = generateTotpSecret();
    const code = totpCode(generated);
    expect(verifyTotp(generated, code)).toBe(true);
    expect(verifyTotp(generated, '000000')).toBe(false);
  });
});

describe('2FA admin flow', () => {
  it('enables 2FA, challenges login, verifies code, and disables 2FA', async () => {
    const login = await agent.post('/api/v1/auth/login').send({ email, password });
    expect(login.status).toBe(200);
    expect(login.body.data.user.twoFactorEnabled).toBe(false);

    const setup = await agent.post('/api/v1/auth/2fa/setup');
    expect(setup.status).toBe(200);
    expect(setup.body.data.secret).toBeTruthy();
    expect(setup.body.data.qrImageDataUrl).toContain('data:image/png;base64,');
    secret = setup.body.data.secret;

    const enable = await agent.post('/api/v1/auth/2fa/enable').send({ code: totpCode(secret!) });
    expect(enable.status).toBe(200);
    expect(enable.body.data.recoveryCodes).toHaveLength(8);

    const me = await agent.get('/api/v1/auth/me');
    expect(me.body.data.user.twoFactorEnabled).toBe(true);

    await agent.post('/api/v1/auth/logout');

    const challenged = await agent.post('/api/v1/auth/login').send({ email, password });
    expect(challenged.status).toBe(200);
    expect(challenged.body.data.requiresTwoFactor).toBe(true);
    expect(challenged.body.data.user).toBeUndefined();
    challengeToken = challenged.body.data.challengeToken as string;
    expect(challengeToken).toBeTruthy();

    const verified = await agent.post('/api/v1/auth/2fa/verify').send({
      challengeToken,
      code: totpCode(secret!),
    });
    expect(verified.status).toBe(200);
    expect(verified.body.data.user.email).toBe(email);
    expect(verified.body.data.user.twoFactorEnabled).toBe(true);

    const disable = await agent.post('/api/v1/auth/2fa/disable').send({
      password,
      code: totpCode(secret!),
    });
    expect(disable.status).toBe(200);

    const afterDisable = await agent.get('/api/v1/auth/me');
    expect(afterDisable.body.data.user.twoFactorEnabled).toBe(false);
  });
});
