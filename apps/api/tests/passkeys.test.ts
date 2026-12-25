import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { env } from '../src/config/env';
import { db, pool } from '../src/db/client';
import { users, webauthnChallenges } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const userEmail = `passkey-${suffix}@example.com`;
const password = 'password-12345';
const agent = request.agent(app);
let userId: string | undefined;

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const created = await db
    .insert(users)
    .values({
      name: 'Passkey Tester',
      email: userEmail,
      passwordHash,
      status: 'approved',
      approvedAt: new Date(),
    })
    .returning({ id: users.id });

  userId = created[0]?.id;
  const login = await agent.post('/api/v1/auth/login').send({ email: userEmail, password });
  expect(login.status).toBe(200);
});

afterAll(async () => {
  await db.delete(webauthnChallenges);
  if (userId) {
    await db.delete(users).where(eq(users.id, userId));
  }
  await pool.end();
});

describe('passkeys', () => {
  it('requires auth for listing passkeys', async () => {
    const response = await request(app).get('/api/v1/auth/passkeys');
    expect(response.status).toBe(401);
  });

  it('lists an empty passkey set for a new account', async () => {
    const response = await agent.get('/api/v1/auth/passkeys');
    expect(response.status).toBe(200);
    expect(response.body.data.items).toEqual([]);
  });

  it('returns WebAuthn registration options for an authenticated user', async () => {
    const response = await agent.post('/api/v1/auth/passkeys/register/options');
    expect(response.status).toBe(200);
    expect(typeof response.body.data.challengeId).toBe('string');
    expect(response.body.data.options.rp.id).toBe(new URL(env.APP_URL).hostname);
    expect(response.body.data.options.challenge).toEqual(expect.any(String));
    expect(response.body.data.options.user.name).toBe(userEmail);
    expect(response.body.data.options.authenticatorSelection.userVerification).toBe('required');
  });

  it('rejects an invalid registration verification response', async () => {
    const options = await agent.post('/api/v1/auth/passkeys/register/options');
    const response = await agent.post('/api/v1/auth/passkeys/register/verify').send({
      challengeId: options.body.data.challengeId,
      response: {
        id: 'invalid',
        rawId: 'invalid',
        type: 'public-key',
        response: {
          clientDataJSON: Buffer.from('{}').toString('base64url'),
          attestationObject: 'invalid',
        },
      },
    });

    expect(response.status).toBe(400);
  });

  it('returns discoverable login options publicly and rejects invalid verification', async () => {
    const optionsResponse = await request(app).post('/api/v1/auth/passkeys/login/options').send({});
    expect(optionsResponse.status).toBe(200);
    expect(typeof optionsResponse.body.data.challengeId).toBe('string');
    expect(optionsResponse.body.data.options.rpId).toBe(new URL(env.APP_URL).hostname);

    const verify = await request(app)
      .post('/api/v1/auth/passkeys/login/verify')
      .send({
        challengeId: optionsResponse.body.data.challengeId,
        response: {
          id: 'missing-credential',
          rawId: 'missing-credential',
          type: 'public-key',
          response: {
            clientDataJSON: Buffer.from('{}').toString('base64url'),
            authenticatorData: 'invalid',
            signature: 'invalid',
          },
        },
      });

    expect(verify.status).toBe(400);
  });

  it('verifies current password for local PassKey activation', async () => {
    const wrong = await agent
      .post('/api/v1/auth/verify-password')
      .send({ password: 'password-salah' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('INVALID_CURRENT_PASSWORD');

    const valid = await agent.post('/api/v1/auth/verify-password').send({ password });
    expect(valid.status).toBe(200);
    expect(valid.body.data.valid).toBe(true);
  });

  it('returns 404 when deleting an unknown passkey', async () => {
    const response = await agent.delete(
      '/api/v1/auth/passkeys/00000000-0000-0000-0000-000000000000',
    );
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
