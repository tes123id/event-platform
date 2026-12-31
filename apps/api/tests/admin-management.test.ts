import type { PlatformSettings } from '@event-platform/shared';
import { and, eq, gte } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { env } from '../src/config/env';
import { db, pool } from '../src/db/client';
import { auditLogs, organizations, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const hasEnvSuperAdmin = Boolean(env.SUPER_ADMIN_EMAIL && env.SUPER_ADMIN_PASSWORD);
const ownerEmail = `admin-org-owner-${suffix}@example.com`;
const adminEmail = `admin-org-super-${suffix}@example.com`;
const ownerAgent = request.agent(app);
const adminAgent = request.agent(app);
const testStartedAt = new Date();

let organizationId: string | undefined;
let secondOrganizationId: string | undefined;
let ownerId: string | undefined;
let adminId: string | undefined;
let eventId: string | undefined;
let settingsBefore: PlatformSettings | undefined;

async function login(agent: typeof ownerAgent, email: string) {
  const response = await agent.post('/api/v1/auth/login').send({ email, password });
  expect(response.status).toBe(200);
}

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const created = await db
    .insert(users)
    .values([
      {
        name: `Admin Org Owner ${suffix}`,
        email: ownerEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
        canCreateOrganization: true,
      },
      {
        name: `Admin Org Super ${suffix}`,
        email: adminEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
        isSuperAdmin: true,
      },
    ])
    .returning({ id: users.id, email: users.email });

  ownerId = created.find((row) => row.email === ownerEmail)?.id;
  adminId = created.find((row) => row.email === adminEmail)?.id;

  await login(ownerAgent, ownerEmail);
  await login(adminAgent, adminEmail);

  const organization = await ownerAgent.post('/api/v1/organizations').send({
    name: `Admin Managed Org ${suffix}`,
  });
  expect(organization.status).toBe(201);
  organizationId = organization.body.data.organization.id;

  const event = await ownerAgent.post(`/api/v1/organizations/${organizationId}/events`).send({
    name: `Admin Managed Event ${suffix}`,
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

  const settings = await adminAgent.get('/api/v1/admin/settings');
  expect(settings.status).toBe(200);
  settingsBefore = settings.body.data.settings as PlatformSettings;
});

afterAll(async () => {
  if (settingsBefore) {
    await adminAgent.patch('/api/v1/admin/settings').send({
      ...settingsBefore,
      platformName: `${settingsBefore.platformName}`.slice(0, 100),
    });
  }

  if (organizationId) {
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, organizationId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
  }

  if (secondOrganizationId) {
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, secondOrganizationId));
    await db.delete(organizations).where(eq(organizations.id, secondOrganizationId));
  }

  if (ownerId) {
    await db.delete(auditLogs).where(eq(auditLogs.entityId, ownerId));
  }

  await db
    .delete(auditLogs)
    .where(
      and(eq(auditLogs.entityType, 'platform_settings'), gte(auditLogs.createdAt, testStartedAt)),
    );

  for (const id of [ownerId, adminId]) {
    if (id) {
      await db.delete(users).where(eq(users.id, id));
    }
  }

  await pool.end();
});

describe('admin organization and event monitoring', () => {
  it('lists organizations and events with platform metrics', async () => {
    const organizationResponse = await adminAgent.get(
      `/api/v1/admin/organizations?search=${encodeURIComponent(`Admin Managed Org ${suffix}`)}`,
    );
    expect(organizationResponse.status).toBe(200);
    expect(organizationResponse.body.data.items).toEqual([
      expect.objectContaining({
        id: organizationId,
        status: 'active',
        memberCount: 1,
        eventCount: 1,
      }),
    ]);

    const eventResponse = await adminAgent.get(
      `/api/v1/admin/events?search=${encodeURIComponent(`Admin Managed Event ${suffix}`)}`,
    );
    expect(eventResponse.status).toBe(200);
    expect(eventResponse.body.data.items).toEqual([
      expect.objectContaining({
        name: `Admin Managed Event ${suffix}`,
        organization: expect.objectContaining({
          id: organizationId,
          name: `Admin Managed Org ${suffix}`,
        }),
        registrations: 0,
        confirmed: 0,
      }),
    ]);
  });

  it('returns admin event detail with general information', async () => {
    const detailResponse = await adminAgent.get(`/api/v1/admin/events/${eventId}`);
    expect(detailResponse.status).toBe(200);
    expect(detailResponse.body.data.event).toEqual(
      expect.objectContaining({
        id: eventId,
        name: `Admin Managed Event ${suffix}`,
        status: 'draft',
        visibility: 'private',
        locationType: 'online',
        registrationType: 'closed',
        registrations: 0,
        confirmed: 0,
        checkedIn: 0,
        sessionCount: 0,
        organization: expect.objectContaining({
          id: organizationId,
          name: `Admin Managed Org ${suffix}`,
        }),
      }),
    );

    const missing = await adminAgent.get(
      '/api/v1/admin/events/00000000-0000-4000-8000-000000000000',
    );
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });

  it('enforces organization creation quota limit', async () => {
    const limited = await adminAgent
      .post(`/api/v1/admin/users/${ownerId}/organization-permission`)
      .send({ canCreateOrganization: true, maxOrganizations: 1, maxActiveEvents: 5 });
    expect(limited.status).toBe(200);

    const blocked = await ownerAgent.post('/api/v1/organizations').send({
      name: `Over Quota Org ${suffix}`,
    });
    // user already owns 1 org from beforeAll
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('ORG_CREATION_LIMIT_REACHED');

    // restore for later tests
    const restored = await adminAgent
      .post(`/api/v1/admin/users/${ownerId}/organization-permission`)
      .send({ canCreateOrganization: true, maxOrganizations: 5, maxActiveEvents: 10 });
    expect(restored.status).toBe(200);
  });

  it('grants and revokes organization creation permission', async () => {
    const revoked = await adminAgent
      .post(`/api/v1/admin/users/${ownerId}/organization-permission`)
      .send({ canCreateOrganization: false });
    expect(revoked.status).toBe(200);
    expect(revoked.body.data.user.canCreateOrganization).toBe(false);

    const blocked = await ownerAgent.post('/api/v1/organizations').send({
      name: `Blocked Org ${suffix}`,
    });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('ORGANIZATION_CREATE_FORBIDDEN');

    const granted = await adminAgent
      .post(`/api/v1/admin/users/${ownerId}/organization-permission`)
      .send({ canCreateOrganization: true, maxOrganizations: 2, maxActiveEvents: 5 });
    expect(granted.status).toBe(200);
    expect(granted.body.data.user.canCreateOrganization).toBe(true);
    expect(granted.body.data.user.maxOrganizations).toBe(2);
    expect(granted.body.data.user.maxActiveEvents).toBe(5);

    const allowed = await ownerAgent.post('/api/v1/organizations').send({
      name: `Allowed Org ${suffix}`,
    });
    expect(allowed.status).toBe(201);
    secondOrganizationId = allowed.body.data.organization.id;

    const protectedAdmin = await adminAgent
      .post(`/api/v1/admin/users/${adminId}/organization-permission`)
      .send({ canCreateOrganization: true });
    expect(protectedAdmin.status).toBe(409);
    expect(protectedAdmin.body.error.code).toBe('SUPER_ADMIN_PROTECTED');
  });

  it('grants admin access to an approved user', async () => {
    const targetEmail = `promoted-admin-${suffix}@example.com`;
    const [target] = await db
      .insert(users)
      .values({
        name: `Promoted Admin ${suffix}`,
        email: targetEmail,
        passwordHash: await hashPassword(password),
        status: 'approved',
        approvedAt: new Date(),
      })
      .returning({ id: users.id });

    try {
      const forbidden = await ownerAgent.post(`/api/v1/admin/users/${target.id}/grant-admin`);
      expect(forbidden.status).toBe(403);

      const granted = await adminAgent.post(`/api/v1/admin/users/${target.id}/grant-admin`);
      expect(granted.status).toBe(200);
      expect(granted.body.data.user.isSuperAdmin).toBe(true);
      expect(granted.body.data.user.isEnvSuperAdmin).toBe(false);

      const promotedAgent = request.agent(app);
      await login(promotedAgent, targetEmail);
      const dashboard = await promotedAgent.get('/api/v1/admin/dashboard');
      expect(dashboard.status).toBe(200);

      const duplicate = await adminAgent.post(`/api/v1/admin/users/${target.id}/grant-admin`);
      expect(duplicate.status).toBe(409);
      expect(duplicate.body.error.code).toBe('ALREADY_SUPER_ADMIN');
    } finally {
      await db
        .delete(auditLogs)
        .where(and(eq(auditLogs.entityType, 'user'), eq(auditLogs.entityId, target.id)));
      await db.delete(users).where(eq(users.id, target.id));
    }
  });

  it('blocks a non-environment super admin from revoking admin access', async () => {
    const targetEmail = `revoke-target-${suffix}@example.com`;
    const [target] = await db
      .insert(users)
      .values({
        name: `Revoke Target ${suffix}`,
        email: targetEmail,
        passwordHash: await hashPassword(password),
        status: 'approved',
        approvedAt: new Date(),
        isSuperAdmin: true,
      })
      .returning({ id: users.id });

    try {
      const denied = await adminAgent.post(`/api/v1/admin/users/${target.id}/revoke-admin`);
      expect(denied.status).toBe(403);
      expect(denied.body.error.code).toBe('FORBIDDEN');

      const rows = await db
        .select({ isSuperAdmin: users.isSuperAdmin })
        .from(users)
        .where(eq(users.id, target.id));
      expect(rows[0]?.isSuperAdmin).toBe(true);
    } finally {
      await db
        .delete(auditLogs)
        .where(and(eq(auditLogs.entityType, 'user'), eq(auditLogs.entityId, target.id)));
      await db.delete(users).where(eq(users.id, target.id));
    }
  });

  it.skipIf(!hasEnvSuperAdmin)(
    'lets the environment super admin revoke another super admin',
    async () => {
      const envAgent = request.agent(app);
      const login = await envAgent.post('/api/v1/auth/login').send({
        email: env.SUPER_ADMIN_EMAIL,
        password: env.SUPER_ADMIN_PASSWORD,
      });
      expect(login.status).toBe(200);
      expect(login.body.data.user.isEnvSuperAdmin).toBe(true);

      const selfRevoke = await envAgent.post(
        `/api/v1/admin/users/${login.body.data.user.id}/revoke-admin`,
      );
      expect(selfRevoke.status).toBe(409);
      expect(selfRevoke.body.error.code).toBe('CANNOT_REVOKE_SELF');

      const targetEmail = `revoke-allowed-${suffix}@example.com`;
      const [target] = await db
        .insert(users)
        .values({
          name: `Revoke Allowed ${suffix}`,
          email: targetEmail,
          passwordHash: await hashPassword(password),
          status: 'approved',
          approvedAt: new Date(),
          isSuperAdmin: true,
        })
        .returning({ id: users.id });

      try {
        const revoked = await envAgent.post(`/api/v1/admin/users/${target.id}/revoke-admin`);
        expect(revoked.status).toBe(200);
        expect(revoked.body.data.user.isSuperAdmin).toBe(false);
        expect(revoked.body.data.user.isEnvSuperAdmin).toBe(false);
      } finally {
        await db
          .delete(auditLogs)
          .where(and(eq(auditLogs.entityType, 'user'), eq(auditLogs.entityId, target.id)));
        await db.delete(users).where(eq(users.id, target.id));
      }
    },
  );

  it('suspends and reactivates an organization', async () => {
    const suspend = await adminAgent
      .post(`/api/v1/admin/organizations/${organizationId}/suspend`)
      .send({ reason: 'Verifikasi administratif' });
    expect(suspend.status).toBe(200);
    expect(suspend.body.data.organization.status).toBe('suspended');

    const blocked = await ownerAgent.post(`/api/v1/organizations/${organizationId}/events`).send({
      name: 'Tidak boleh dibuat',
      locationType: 'online',
      timezone: 'Asia/Jakarta',
      startsAt: new Date(Date.now() + 86_400_000).toISOString(),
      endsAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      registrationType: 'closed',
      registrationApprovalMode: 'auto_confirm',
      visibility: 'private',
    });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('ORGANIZATION_SUSPENDED');

    const reactivate = await adminAgent.post(
      `/api/v1/admin/organizations/${organizationId}/reactivate`,
    );
    expect(reactivate.status).toBe(200);
    expect(reactivate.body.data.organization.status).toBe('active');
  });

  it('updates platform settings and records audit log', async () => {
    const updated = await adminAgent.patch('/api/v1/admin/settings').send({
      platformName: 'EventPlatform Test',
      supportEmail: 'support-test@example.com',
      defaultEventTimezone: 'Asia/Makassar',
      registrationEnabled: true,
      whatsappEnabled: true,
      emailSessionId: 'email-session-test',
      whatsappSessionId: 'wa-session-test',
      logoLightUrl: '',
      logoDarkUrl: '',
      faviconUrl: '',
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data.settings).toMatchObject({
      platformName: 'EventPlatform Test',
      supportEmail: 'support-test@example.com',
      defaultEventTimezone: 'Asia/Makassar',
      registrationEnabled: true,
      whatsappEnabled: true,
      emailSessionId: 'email-session-test',
      whatsappSessionId: 'wa-session-test',
      logoLightUrl: '',
      logoDarkUrl: '',
      faviconUrl: '',
    });

    const audit = await adminAgent.get('/api/v1/admin/audit-logs?action=platform.settings.update');
    expect(audit.status).toBe(200);
    expect(audit.body.data.items.length).toBeGreaterThan(0);
  });

  it('reports Notif System session configuration', async () => {
    const response = await adminAgent.get('/api/v1/admin/notification-sessions');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      items: [],
      configured: false,
    });
  });

  it('exposes platform branding publicly', async () => {
    const response = await request(app).get('/api/v1/public/branding');

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      platformName: expect.any(String),
      logoLightUrl: expect.any(String),
      logoDarkUrl: expect.any(String),
      faviconUrl: expect.any(String),
    });
  });

  it('rejects an unsafe branding asset URL', async () => {
    const before = await adminAgent.get('/api/v1/admin/settings');
    const response = await adminAgent.patch('/api/v1/admin/settings').send({
      ...before.body.data.settings,
      logoLightUrl: 'javascript:alert(1)',
    });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('exports filtered audit logs as CSV', async () => {
    const response = await adminAgent.get(
      '/api/v1/admin/audit-logs/export?format=csv&action=platform.settings.update',
    );

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/csv');
    expect(response.text).toContain('Waktu');
    expect(response.text).toContain('platform.settings.update');
  });

  it('runs a background audit log export job', async () => {
    const created = await adminAgent.post('/api/v1/admin/exports').send({
      type: 'audit_log',
      format: 'csv',
      filters: { action: 'platform.settings.update' },
    });

    expect(created.status).toBe(202);
    const jobId = created.body.data.job.id as string;
    expect(jobId).toBeTruthy();

    let job = created.body.data.job as { status: string };
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const status = await adminAgent.get(`/api/v1/admin/exports/${jobId}`);
      job = status.body.data.job;
      if (job.status === 'completed' || job.status === 'failed') {
        break;
      }
    }

    expect(job.status).toBe('completed');

    const download = await adminAgent.get(`/api/v1/admin/exports/${jobId}/download`);
    expect(download.status).toBe(200);
    expect(download.headers['content-type']).toContain('text/csv');
    expect(download.text).toContain('platform.settings.update');
  });
});
