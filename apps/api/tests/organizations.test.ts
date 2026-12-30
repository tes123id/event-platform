import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { count, eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { env } from '../src/config/env';
import { db, pool } from '../src/db/client';
import { auditLogs, organizationInvitations, organizations, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const tinyPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z8WQAAAAASUVORK5CYII=',
  'base64',
);
const uploadedImageUrls: string[] = [];
const ownerEmail = `org-owner-${suffix}@example.com`;
const managerEmail = `org-manager-${suffix}@example.com`;
const outsiderEmail = `org-outsider-${suffix}@example.com`;

const ownerAgent = request.agent(app);
const managerAgent = request.agent(app);
const outsiderAgent = request.agent(app);

let organizationId: string | undefined;
let managerMemberId: string | undefined;
let outsiderMemberId: string | undefined;
let acceptedInvitationId: string | undefined;
let userIds: string[] = [];

async function login(agent: ReturnType<typeof request.agent>, email: string): Promise<void> {
  const response = await agent.post('/api/v1/auth/login').send({ email, password });
  expect(response.status).toBe(200);
}

async function inviteAndAccept(
  inviter: ReturnType<typeof request.agent>,
  invitee: ReturnType<typeof request.agent>,
  email: string,
  roleKey: string,
): Promise<string> {
  const invitation = await inviter
    .post(`/api/v1/organizations/${organizationId}/invitations`)
    .send({ email, roleKey });

  expect(invitation.status).toBe(201);

  const inviteUrl = invitation.body.data.inviteUrl as string;
  const token = inviteUrl.split('/invitations/')[1];
  expect(token).toBeTruthy();

  const accepted = await invitee.post(`/api/v1/invitations/${token}/accept`);
  expect(accepted.status).toBe(200);

  return invitation.body.data.invitation.id as string;
}

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const createdUsers = await db
    .insert(users)
    .values([
      {
        name: 'ORG Owner',
        email: ownerEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
        canCreateOrganization: true,
      },
      {
        name: 'ORG Manager',
        email: managerEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
      },
      {
        name: 'ORG Outsider',
        email: outsiderEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
      },
    ])
    .returning();

  userIds = createdUsers.map((user) => user.id);

  await login(ownerAgent, ownerEmail);
  await login(managerAgent, managerEmail);
  await login(outsiderAgent, outsiderEmail);
});

afterAll(async () => {
  for (const url of uploadedImageUrls) {
    const relative = url.replace('/uploads/', '');
    await unlink(path.resolve(env.UPLOAD_DIR, relative)).catch(() => undefined);
  }

  if (organizationId) {
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, organizationId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
  }

  if (userIds.length > 0) {
    await db.delete(users).where(inArray(users.id, userIds));
  }

  await pool.end();
});

describe('organizations, members, invitations, and tenant isolation', () => {
  it('blocks organization creation without platform permission', async () => {
    const response = await outsiderAgent.post('/api/v1/organizations').send({
      name: 'Organisasi Tanpa Izin',
    });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ORGANIZATION_CREATE_FORBIDDEN');
  });

  it('creates an organization and makes the creator its owner', async () => {
    const response = await ownerAgent.post('/api/v1/organizations').send({
      name: 'Komunitas ORG Test',
      description: 'Organisasi untuk pengujian organisasi',
      contactEmail: ownerEmail,
    });

    expect(response.status).toBe(201);
    expect(response.body.data.organization).toMatchObject({
      name: 'Komunitas ORG Test',
      status: 'active',
      membership: {
        roleKey: 'org_owner',
        status: 'active',
      },
    });

    organizationId = response.body.data.organization.id;
  });

  it('lists only organizations the user belongs to', async () => {
    const ownerList = await ownerAgent.get('/api/v1/organizations');
    expect(ownerList.status).toBe(200);
    expect(ownerList.body.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: organizationId,
          membership: expect.objectContaining({ roleKey: 'org_owner' }),
        }),
      ]),
    );

    const outsiderList = await outsiderAgent.get('/api/v1/organizations');
    expect(outsiderList.status).toBe(200);
    expect(outsiderList.body.data.items).toHaveLength(0);
  });

  it('returns 404 when another organization member accesses the tenant', async () => {
    const response = await outsiderAgent.get(`/api/v1/organizations/${organizationId}`);
    expect(response.status).toBe(404);
  });

  it('invites a manager and lets them accept the invitation', async () => {
    const invitationId = await inviteAndAccept(
      ownerAgent,
      managerAgent,
      managerEmail,
      'org_manager',
    );

    acceptedInvitationId = invitationId;
    expect(invitationId).toBeTruthy();

    const detail = await managerAgent.get(`/api/v1/organizations/${organizationId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.organization.membership.roleKey).toBe('org_manager');

    const managerNotifications = await managerAgent.get('/api/v1/notifications');
    expect(managerNotifications.status).toBe(200);
    const invitationNotification = managerNotifications.body.data.items.find(
      (notification: { type: string }) => notification.type === 'organization.invitation.received',
    );
    expect(invitationNotification).toMatchObject({
      type: 'organization.invitation.received',
      readAt: null,
      url: expect.stringContaining('/invitations/'),
    });
    expect(managerNotifications.body.data.unreadCount).toBeGreaterThan(0);

    const ownerNotifications = await ownerAgent.get('/api/v1/notifications');
    expect(ownerNotifications.body.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'organization.invitation.accepted' }),
      ]),
    );

    const markRead = await managerAgent.post(
      `/api/v1/notifications/${invitationNotification.id}/read`,
    );
    expect(markRead.status).toBe(200);
    expect(markRead.body.data.notification.readAt).toBeTruthy();

    const markAll = await managerAgent.post('/api/v1/notifications/read-all');
    expect(markAll.status).toBe(200);

    const afterRead = await managerAgent.get('/api/v1/notifications');
    expect(afterRead.body.data.unreadCount).toBe(0);
  });

  it('lets the owner view members while a manager cannot manage them', async () => {
    const ownerMembers = await ownerAgent.get(`/api/v1/organizations/${organizationId}/members`);
    expect(ownerMembers.status).toBe(200);
    expect(ownerMembers.body.data.items).toHaveLength(2);

    managerMemberId = ownerMembers.body.data.items.find(
      (member: { email: string }) => member.email === managerEmail,
    )?.id;

    expect(managerMemberId).toBeTruthy();

    const managerMembers = await managerAgent.get(
      `/api/v1/organizations/${organizationId}/members`,
    );
    expect(managerMembers.status).toBe(403);
  });

  it('forbids a manager from inviting or updating the organization', async () => {
    const invite = await managerAgent
      .post(`/api/v1/organizations/${organizationId}/invitations`)
      .send({ email: outsiderEmail, roleKey: 'org_manager' });
    expect(invite.status).toBe(403);

    const update = await managerAgent
      .patch(`/api/v1/organizations/${organizationId}`)
      .send({ name: 'Tidak boleh berubah' });
    expect(update.status).toBe(403);
  });

  it('uploads, lists, and removes an organization logo', async () => {
    const managerUpload = await managerAgent
      .post(`/api/v1/organizations/${organizationId}/logo`)
      .attach('file', tinyPng, { filename: 'logo.png', contentType: 'image/png' });
    expect(managerUpload.status).toBe(403);

    const wrongType = await ownerAgent
      .post(`/api/v1/organizations/${organizationId}/logo`)
      .attach('file', Buffer.from('not an image'), {
        filename: 'logo.txt',
        contentType: 'text/plain',
      });
    expect(wrongType.status).toBe(422);
    expect(wrongType.body.error.code).toBe('INVALID_FILE_TYPE');

    const wrongSignature = await ownerAgent
      .post(`/api/v1/organizations/${organizationId}/logo`)
      .attach('file', Buffer.from('not really a png'), {
        filename: 'logo.png',
        contentType: 'image/png',
      });
    expect(wrongSignature.status).toBe(422);
    expect(wrongSignature.body.error.code).toBe('INVALID_FILE_TYPE');

    const uploaded = await ownerAgent
      .post(`/api/v1/organizations/${organizationId}/logo`)
      .attach('file', tinyPng, { filename: 'logo.png', contentType: 'image/png' });

    expect(uploaded.status).toBe(200);
    const logoUrl = uploaded.body.data.organization.logoUrl as string;
    expect(logoUrl).toContain('/uploads/organization-logos/');
    uploadedImageUrls.push(logoUrl);

    const list = await ownerAgent.get('/api/v1/organizations');
    expect(list.status).toBe(200);
    expect(list.body.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: organizationId,
          logoUrl,
        }),
      ]),
    );

    const removed = await ownerAgent.delete(`/api/v1/organizations/${organizationId}/logo`);
    expect(removed.status).toBe(200);
    expect(removed.body.data.organization.logoUrl).toBeNull();
  });

  it('updates organization profile and changes a member role', async () => {
    const update = await ownerAgent
      .patch(`/api/v1/organizations/${organizationId}`)
      .send({ name: 'Komunitas ORG Updated' });
    expect(update.status).toBe(200);
    expect(update.body.data.organization.name).toBe('Komunitas ORG Updated');

    const roleChange = await ownerAgent
      .patch(`/api/v1/organizations/${organizationId}/members/${managerMemberId}`)
      .send({ roleKey: 'event_staff' });
    expect(roleChange.status).toBe(200);
    expect(roleChange.body.data.member.roleKey).toBe('event_staff');
  });

  it('removes a member and immediately removes tenant access', async () => {
    const removal = await ownerAgent.delete(
      `/api/v1/organizations/${organizationId}/members/${managerMemberId}`,
    );
    expect(removal.status).toBe(200);

    const access = await managerAgent.get(`/api/v1/organizations/${organizationId}`);
    expect(access.status).toBe(404);
  });

  it('rejects an invitation when the logged-in email does not match', async () => {
    const invitation = await ownerAgent
      .post(`/api/v1/organizations/${organizationId}/invitations`)
      .send({ email: outsiderEmail, roleKey: 'org_manager' });
    expect(invitation.status).toBe(201);

    const token = (invitation.body.data.inviteUrl as string).split('/invitations/')[1];
    const wrongUser = await managerAgent.post(`/api/v1/invitations/${token}/accept`);
    expect(wrongUser.status).toBe(403);
    expect(wrongUser.body.error.code).toBe('FORBIDDEN');

    const revoke = await ownerAgent.delete(
      `/api/v1/organizations/${organizationId}/invitations/${invitation.body.data.invitation.id}`,
    );
    expect(revoke.status).toBe(200);
  });

  it('invites an outsider and transfers ownership with password confirmation', async () => {
    await inviteAndAccept(ownerAgent, outsiderAgent, outsiderEmail, 'org_manager');

    const members = await ownerAgent.get(`/api/v1/organizations/${organizationId}/members`);
    outsiderMemberId = members.body.data.items.find(
      (member: { email: string }) => member.email === outsiderEmail,
    )?.id;
    expect(outsiderMemberId).toBeTruthy();

    const transfer = await ownerAgent
      .post(`/api/v1/organizations/${organizationId}/transfer-owner`)
      .send({ memberId: outsiderMemberId, password });

    expect(transfer.status).toBe(200);
    expect(transfer.body.data.organization.membership.roleKey).toBe('org_manager');

    const newOwnerView = await outsiderAgent.get(`/api/v1/organizations/${organizationId}`);
    expect(newOwnerView.status).toBe(200);
    expect(newOwnerView.body.data.organization.membership.roleKey).toBe('org_owner');
  });

  it('lets the owner copy pending invitation links and blocks inactive invitations', async () => {
    const acceptedLink = await outsiderAgent.get(
      `/api/v1/organizations/${organizationId}/invitations/${acceptedInvitationId}/link`,
    );
    expect(acceptedLink.status).toBe(409);
    expect(acceptedLink.body.error.code).toBe('INVITATION_ACCEPTED');

    const forbidden = await ownerAgent.get(
      `/api/v1/organizations/${organizationId}/invitations/${acceptedInvitationId}/link`,
    );
    expect(forbidden.status).toBe(403);

    const pendingEmail = `org-invite-link-${suffix}@example.com`;
    const created = await outsiderAgent
      .post(`/api/v1/organizations/${organizationId}/invitations`)
      .send({ email: pendingEmail, roleKey: 'event_staff' });
    expect(created.status).toBe(201);

    const invitationId = created.body.data.invitation.id as string;
    const inviteUrl = created.body.data.inviteUrl as string;

    const copied = await outsiderAgent.get(
      `/api/v1/organizations/${organizationId}/invitations/${invitationId}/link`,
    );
    expect(copied.status).toBe(200);
    expect(copied.body.data.inviteUrl).toBe(inviteUrl);

    await db
      .update(organizationInvitations)
      .set({ tokenEncrypted: null })
      .where(eq(organizationInvitations.id, invitationId));

    const reissued = await outsiderAgent.get(
      `/api/v1/organizations/${organizationId}/invitations/${invitationId}/link`,
    );
    expect(reissued.status).toBe(200);
    expect(reissued.body.data.inviteUrl).not.toBe(inviteUrl);

    const reissuedAgain = await outsiderAgent.get(
      `/api/v1/organizations/${organizationId}/invitations/${invitationId}/link`,
    );
    expect(reissuedAgain.status).toBe(200);
    expect(reissuedAgain.body.data.inviteUrl).toBe(reissued.body.data.inviteUrl);

    const expiredEmail = `org-invite-expired-${suffix}@example.com`;
    const expiring = await outsiderAgent
      .post(`/api/v1/organizations/${organizationId}/invitations`)
      .send({ email: expiredEmail, roleKey: 'event_staff' });
    expect(expiring.status).toBe(201);

    await db
      .update(organizationInvitations)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(organizationInvitations.id, expiring.body.data.invitation.id));

    const expiredLink = await outsiderAgent.get(
      `/api/v1/organizations/${organizationId}/invitations/${expiring.body.data.invitation.id}/link`,
    );
    expect(expiredLink.status).toBe(409);
    expect(expiredLink.body.error.code).toBe('INVITATION_EXPIRED');

    const revoke = await outsiderAgent.delete(
      `/api/v1/organizations/${organizationId}/invitations/${invitationId}`,
    );
    expect(revoke.status).toBe(200);

    const revokedLink = await outsiderAgent.get(
      `/api/v1/organizations/${organizationId}/invitations/${invitationId}/link`,
    );
    expect(revokedLink.status).toBe(409);
    expect(revokedLink.body.error.code).toBe('INVITATION_REVOKED');
  });

  it('blocks writes when the organization is suspended', async () => {
    await db
      .update(organizations)
      .set({ status: 'suspended' })
      .where(eq(organizations.id, organizationId!));

    const update = await outsiderAgent
      .patch(`/api/v1/organizations/${organizationId}`)
      .send({ name: 'Tidak boleh saat suspended' });

    expect(update.status).toBe(403);
    expect(update.body.error.code).toBe('ORGANIZATION_SUSPENDED');

    await db
      .update(organizations)
      .set({ status: 'active' })
      .where(eq(organizations.id, organizationId!));
  });

  it('records audit logs for sensitive organization actions', async () => {
    const auditRows = await db
      .select({ count: count() })
      .from(auditLogs)
      .where(eq(auditLogs.organizationId, organizationId!));

    expect(Number(auditRows[0]?.count ?? 0)).toBeGreaterThan(0);
  });
});
