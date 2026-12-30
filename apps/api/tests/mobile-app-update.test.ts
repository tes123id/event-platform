import type { MobileAppUpdateConfig } from '@event-platform/shared';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { env } from '../src/config/env';
import { db, pool } from '../src/db/client';
import { auditLogs, platformSettings, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const adminEmail = `mobile-update-admin-${suffix}@example.com`;
const userEmail = `mobile-update-user-${suffix}@example.com`;
const adminAgent = request.agent(app);
const userAgent = request.agent(app);
let adminId: string | undefined;
let userId: string | undefined;
let initialConfig: MobileAppUpdateConfig | undefined;

const settingKeys = [
  'mobile_app_latest_version',
  'mobile_app_latest_build_number',
  'mobile_app_download_url',
  'mobile_app_update_required',
  'mobile_app_release_notes',
];

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const created = await db
    .insert(users)
    .values([
      {
        name: 'Mobile Update Admin',
        email: adminEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
        isSuperAdmin: true,
      },
      {
        name: 'Mobile Update User',
        email: userEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
      },
    ])
    .returning({ id: users.id, email: users.email });

  adminId = created.find((row) => row.email === adminEmail)?.id;
  userId = created.find((row) => row.email === userEmail)?.id;

  const adminLogin = await adminAgent
    .post('/api/v1/auth/login')
    .send({ email: adminEmail, password });
  expect(adminLogin.status).toBe(200);
  const userLogin = await userAgent.post('/api/v1/auth/login').send({ email: userEmail, password });
  expect(userLogin.status).toBe(200);

  const current = await adminAgent.get('/api/v1/admin/mobile-app-update');
  expect(current.status).toBe(200);
  initialConfig = current.body.data.update as MobileAppUpdateConfig;
});

afterAll(async () => {
  if (initialConfig) {
    await adminAgent.patch('/api/v1/admin/mobile-app-update').send({
      latestVersion: initialConfig.latestVersion,
      latestBuildNumber: initialConfig.latestBuildNumber,
      downloadUrl: initialConfig.downloadUrl,
      required: initialConfig.required,
      releaseNotes: initialConfig.releaseNotes,
    });
  }
  await db.delete(platformSettings).where(inArray(platformSettings.key, settingKeys));
  await db.delete(auditLogs).where(eq(auditLogs.entityId, 'mobile_app_update'));
  if (adminId) await db.delete(users).where(eq(users.id, adminId));
  if (userId) await db.delete(users).where(eq(users.id, userId));
  await pool.end();
});

describe('mobile app update settings', () => {
  it('blocks non super admin from managing mobile update config', async () => {
    const response = await userAgent.patch('/api/v1/admin/mobile-app-update').send({
      latestVersion: '',
      latestBuildNumber: null,
      downloadUrl: '',
      required: false,
      releaseNotes: '',
    });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('validates version and download URL', async () => {
    const withoutUrl = await adminAgent.patch('/api/v1/admin/mobile-app-update').send({
      latestVersion: '1.0.3',
      latestBuildNumber: 4,
      downloadUrl: '',
      required: false,
      releaseNotes: '',
    });
    expect(withoutUrl.status).toBe(422);

    const withoutBuild = await adminAgent.patch('/api/v1/admin/mobile-app-update').send({
      latestVersion: '1.0.3',
      downloadUrl: 'https://event.tes123.id/app.apk',
      required: false,
      releaseNotes: '',
    });
    expect(withoutBuild.status).toBe(422);

    const badVersion = await adminAgent.patch('/api/v1/admin/mobile-app-update').send({
      latestVersion: '1.0',
      latestBuildNumber: 4,
      downloadUrl: 'https://event.tes123.id/app.apk',
      required: false,
      releaseNotes: '',
    });
    expect(badVersion.status).toBe(422);

    const badUrl = await adminAgent.patch('/api/v1/admin/mobile-app-update').send({
      latestVersion: '1.0.3',
      latestBuildNumber: 4,
      downloadUrl: 'javascript:alert(1)',
      required: false,
      releaseNotes: '',
    });
    expect(badUrl.status).toBe(422);
  });

  it('updates and exposes optional mobile update config', async () => {
    const downloadPageUrl = `${env.APP_URL.replace(/\/+$/, '')}/get-app`;
    const apkUrl = 'https://event.tes123.id/downloads/event-123-1.0.3.apk';
    const update = await adminAgent.patch('/api/v1/admin/mobile-app-update').send({
      latestVersion: '1.0.3',
      latestBuildNumber: 4,
      downloadUrl: apkUrl,
      required: false,
      releaseNotes: 'Perbaikan bug dan fitur baru.',
    });
    expect(update.status).toBe(200);
    expect(update.body.data.update).toEqual({
      enabled: true,
      latestVersion: '1.0.3',
      latestBuildNumber: 4,
      downloadUrl: apkUrl,
      downloadPageUrl,
      required: false,
      releaseNotes: 'Perbaikan bug dan fitur baru.',
    });

    const publicResponse = await request(app).get('/api/v1/public/mobile-app/version');
    expect(publicResponse.status).toBe(200);
    expect(publicResponse.body.data).toEqual({
      enabled: true,
      latestVersion: '1.0.3',
      latestBuildNumber: 4,
      downloadUrl: downloadPageUrl,
      required: false,
      releaseNotes: 'Perbaikan bug dan fitur baru.',
    });

    const redirectResponse = await request(app).get('/get-app').redirects(0);
    expect(redirectResponse.status).toBe(302);
    expect(redirectResponse.headers.location).toBe(apkUrl);
  });

  it('supports required updates', async () => {
    const update = await adminAgent.patch('/api/v1/admin/mobile-app-update').send({
      latestVersion: '1.0.4',
      latestBuildNumber: 5,
      downloadUrl: 'https://event.tes123.id/downloads/event-123-1.0.4.apk',
      required: true,
      releaseNotes: '',
    });
    expect(update.status).toBe(200);
    expect(update.body.data.update.required).toBe(true);
    expect(update.body.data.update.latestBuildNumber).toBe(5);

    const publicResponse = await request(app).get('/api/v1/public/mobile-app/version');
    expect(publicResponse.body.data.required).toBe(true);
  });

  it('can disable update checks with empty values', async () => {
    const update = await adminAgent.patch('/api/v1/admin/mobile-app-update').send({
      latestVersion: '',
      latestBuildNumber: null,
      downloadUrl: '',
      required: true,
      releaseNotes: '',
    });
    expect(update.status).toBe(200);
    expect(update.body.data.update.enabled).toBe(false);
    expect(update.body.data.update.latestBuildNumber).toBeNull();
    expect(update.body.data.update.required).toBe(false);

    const publicResponse = await request(app).get('/api/v1/public/mobile-app/version');
    expect(publicResponse.body.data.enabled).toBe(false);
    expect(publicResponse.body.data.downloadUrl).toBe('');

    const redirectResponse = await request(app).get('/get-app').redirects(0);
    expect(redirectResponse.status).toBe(404);
  });
});
