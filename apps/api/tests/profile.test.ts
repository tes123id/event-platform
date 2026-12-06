import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../src/app';
import { db, pool } from '../src/db/client';
import { auditLogs, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

const mailerMocks = vi.hoisted(() => ({
  codes: [] as string[],
}));

const whatsappMocks = vi.hoisted(() => ({
  messages: [] as string[],
}));

vi.mock('../src/lib/mailer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/mailer')>();

  return {
    ...actual,
    sendVerificationCodeEmail: vi.fn(async (input: { code: string }): Promise<boolean> => {
      mailerMocks.codes.push(input.code);
      return true;
    }),
  };
});

vi.mock('../src/lib/whatsapp', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/whatsapp')>();

  return {
    ...actual,
    sendWhatsAppMessage: vi.fn(async (input: { message: string }): Promise<boolean> => {
      whatsappMocks.messages.push(input.message);
      return true;
    }),
  };
});

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
let email = `profile-${suffix}@example.com`;
const newEmail = `profile-new-${suffix}@example.com`;
let userId: string | undefined;
const agent = request.agent(app);

function latestMailCode(): string {
  const code = mailerMocks.codes.at(-1);
  expect(code).toBeTruthy();
  return code!;
}

function latestWhatsAppCode(): string {
  const message = whatsappMocks.messages.at(-1);
  expect(message).toBeTruthy();
  const match = message!.match(/\b(\d{6})\b/);
  expect(match?.[1]).toBeTruthy();
  return match![1];
}

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const rows = await db
    .insert(users)
    .values({
      name: 'Profile Test',
      email,
      passwordHash,
      status: 'approved',
      approvedAt: new Date(),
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

describe('profile and security', () => {
  it('updates profile, verifies email and WhatsApp, and enables email 2FA', async () => {
    const login = await agent.post('/api/v1/auth/login').send({ email, password });
    expect(login.status).toBe(200);
    expect(login.body.data.user.emailVerified).toBe(false);
    expect(login.body.data.user.phone).toBeNull();

    const rename = await agent.patch('/api/v1/auth/profile').send({ name: 'Profile Updated' });
    expect(rename.status).toBe(200);
    expect(rename.body.data.user.name).toBe('Profile Updated');

    const verifyEmailSend = await agent
      .post('/api/v1/auth/profile/email/send-code')
      .send({ email, password });
    expect(verifyEmailSend.status).toBe(200);
    expect(verifyEmailSend.body.data.purpose).toBe('email_verify');

    const verifyEmail = await agent
      .post('/api/v1/auth/profile/email/verify')
      .send({ code: latestMailCode() });
    expect(verifyEmail.status).toBe(200);
    expect(verifyEmail.body.data.user.emailVerified).toBe(true);

    const changeEmailSend = await agent
      .post('/api/v1/auth/profile/email/send-code')
      .send({ email: newEmail, password });
    expect(changeEmailSend.status).toBe(200);
    expect(changeEmailSend.body.data.purpose).toBe('email_change');

    const changeEmail = await agent
      .post('/api/v1/auth/profile/email/verify')
      .send({ code: latestMailCode() });
    expect(changeEmail.status).toBe(200);
    expect(changeEmail.body.data.user.email).toBe(newEmail);
    expect(changeEmail.body.data.user.emailVerified).toBe(true);
    email = newEmail;

    const savePhone = await agent
      .patch('/api/v1/auth/profile/phone')
      .send({ phone: '0812-3456-7890' });
    expect(savePhone.status).toBe(200);
    expect(savePhone.body.data.phone).toBe('+6281234567890');
    expect(savePhone.body.data.sent).toBe(true);

    const verifyPhone = await agent
      .post('/api/v1/auth/profile/phone/verify')
      .send({ code: latestWhatsAppCode() });
    expect(verifyPhone.status).toBe(200);
    expect(verifyPhone.body.data.user.phoneVerified).toBe(true);

    const setupEmailTwoFactor = await agent.post('/api/v1/auth/2fa/email/setup');
    expect(setupEmailTwoFactor.status).toBe(200);
    expect(setupEmailTwoFactor.body.data.emailHint).toContain('*');

    const enableEmailTwoFactor = await agent
      .post('/api/v1/auth/2fa/email/enable')
      .send({ code: latestMailCode() });
    expect(enableEmailTwoFactor.status).toBe(200);
    expect(enableEmailTwoFactor.body.data.user.twoFactorEmailEnabled).toBe(true);

    await agent.post('/api/v1/auth/logout');

    const challenged = await agent.post('/api/v1/auth/login').send({ email, password });
    expect(challenged.status).toBe(200);
    expect(challenged.body.data.requiresTwoFactor).toBe(true);
    expect(challenged.body.data.method).toBe('email');
    expect(challenged.body.data.user).toBeUndefined();

    const verified = await agent.post('/api/v1/auth/2fa/verify').send({
      challengeToken: challenged.body.data.challengeToken,
      code: latestMailCode(),
    });
    expect(verified.status).toBe(200);
    expect(verified.body.data.user.email).toBe(newEmail);

    const disable = await agent.post('/api/v1/auth/2fa/email/disable').send({ password });
    expect(disable.status).toBe(200);
    expect(disable.body.data.user.twoFactorEmailEnabled).toBe(false);
  });
});
