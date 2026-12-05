import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { db, pool } from '../src/db/client';
import { auditLogs, organizations, users } from '../src/db/schema';
import { hashPassword } from '../src/lib/crypto';

const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const password = 'password-12345';
const ownerEmail = `role-owner-${suffix}@example.com`;
const memberEmail = `role-member-${suffix}@example.com`;

const ownerAgent = request.agent(app);
const memberAgent = request.agent(app);

let organizationId: string | undefined;
let roleId: string | undefined;
let roleKey: string | undefined;
let memberId: string | undefined;
let eventId: string | undefined;
let userIds: string[] = [];

async function login(agent: ReturnType<typeof request.agent>, email: string) {
  const response = await agent.post('/api/v1/auth/login').send({ email, password });
  expect(response.status).toBe(200);
}

beforeAll(async () => {
  const passwordHash = await hashPassword(password);
  const created = await db
    .insert(users)
    .values([
      {
        name: 'Role Owner',
        email: ownerEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
        canCreateOrganization: true,
      },
      {
        name: 'Role Member',
        email: memberEmail,
        passwordHash,
        status: 'approved',
        approvedAt: new Date(),
      },
    ])
    .returning();

  userIds = created.map((user) => user.id);
  await login(ownerAgent, ownerEmail);
  await login(memberAgent, memberEmail);

  const organization = await ownerAgent.post('/api/v1/organizations').send({
    name: 'Role Custom Organization',
    description: 'Organization for custom role tests',
  });
  expect(organization.status).toBe(201);
  organizationId = organization.body.data.organization.id;
});

afterAll(async () => {
  if (organizationId) {
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, organizationId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
  }
  if (userIds.length > 0) {
    await db.delete(users).where(inArray(users.id, userIds));
  }
  await pool.end();
});

describe('custom organization roles', () => {
  it('creates a custom role with granular permissions', async () => {
    const response = await ownerAgent.post(`/api/v1/organizations/${organizationId}/roles`).send({
      name: 'Koordinator Event',
      permissions: ['organization.view', 'event.create', 'report.view'],
    });

    expect(response.status).toBe(201);
    expect(response.body.data.role).toMatchObject({
      name: 'Koordinator Event',
      isSystem: false,
    });
    expect(response.body.data.role.permissions).toEqual(
      expect.arrayContaining(['organization.view', 'event.create', 'report.view']),
    );

    roleId = response.body.data.role.id;
    roleKey = response.body.data.role.key;
    expect(roleKey).toMatch(/^custom_/);
  });

  it('rejects invalid permissions and duplicate role names', async () => {
    const invalid = await ownerAgent.post(`/api/v1/organizations/${organizationId}/roles`).send({
      name: 'Role Tidak Valid',
      permissions: ['platform.admin'],
    });
    expect(invalid.status).toBe(422);

    const duplicate = await ownerAgent.post(`/api/v1/organizations/${organizationId}/roles`).send({
      name: 'koordinator event',
      permissions: ['organization.view', 'report.view'],
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('ROLE_NAME_EXISTS');
  });

  it('lists custom roles for the organization', async () => {
    const response = await ownerAgent.get(`/api/v1/organizations/${organizationId}/roles`);

    expect(response.status).toBe(200);
    expect(response.body.data.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: roleId,
          key: roleKey,
          name: 'Koordinator Event',
          isSystem: false,
        }),
      ]),
    );
  });

  it('invites a member with the custom role and applies its permissions', async () => {
    const invitation = await ownerAgent
      .post(`/api/v1/organizations/${organizationId}/invitations`)
      .send({ email: memberEmail, roleKey });

    expect(invitation.status).toBe(201);
    expect(invitation.body.data.invitation.roleName).toBe('Koordinator Event');

    const token = (invitation.body.data.inviteUrl as string).split('/invitations/')[1];
    const accepted = await memberAgent.post(`/api/v1/invitations/${token}/accept`);
    expect(accepted.status).toBe(200);

    const detail = await memberAgent.get(`/api/v1/organizations/${organizationId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.organization.membership).toMatchObject({
      roleKey,
      roleName: 'Koordinator Event',
      roleScope: 'organization',
    });
    expect(detail.body.data.organization.permissions).toEqual(
      expect.arrayContaining(['organization.view', 'event.create', 'report.view']),
    );

    const members = await ownerAgent.get(`/api/v1/organizations/${organizationId}/members`);
    memberId = members.body.data.items.find(
      (member: { email: string }) => member.email === memberEmail,
    )?.id;
    expect(memberId).toBeTruthy();
  });

  it('lets the custom role create events and blocks member or role management', async () => {
    const created = await memberAgent.post(`/api/v1/organizations/${organizationId}/events`).send({
      name: 'Event Role Kustom',
      description: 'Event yang dibuat oleh pemilik role kustom',
      locationType: 'physical',
      locationName: 'Jakarta',
      timezone: 'Asia/Jakarta',
      startsAt: '2027-08-01T02:00:00.000Z',
      endsAt: '2027-08-01T08:00:00.000Z',
      registrationType: 'open',
      registrationApprovalMode: 'auto_confirm',
      visibility: 'public',
    });

    expect(created.status).toBe(201);
    eventId = created.body.data.event.id;

    const members = await memberAgent.get(`/api/v1/organizations/${organizationId}/members`);
    expect(members.status).toBe(403);

    const roles = await memberAgent.get(`/api/v1/organizations/${organizationId}/roles`);
    expect(roles.status).toBe(403);
  });

  it('updates permissions and enforces them immediately', async () => {
    const updated = await ownerAgent
      .patch(`/api/v1/organizations/${organizationId}/roles/${roleId}`)
      .send({ permissions: ['organization.view', 'report.view'] });

    expect(updated.status).toBe(200);
    expect(updated.body.data.role.permissions).toEqual(
      expect.arrayContaining(['organization.view', 'report.view']),
    );
    expect(updated.body.data.role.permissions).not.toContain('event.create');

    const blocked = await memberAgent.post(`/api/v1/organizations/${organizationId}/events`).send({
      name: 'Event Diblokir',
      locationType: 'physical',
      timezone: 'Asia/Jakarta',
      startsAt: '2027-08-02T02:00:00.000Z',
      endsAt: '2027-08-02T08:00:00.000Z',
      registrationType: 'open',
      registrationApprovalMode: 'auto_confirm',
      visibility: 'public',
    });
    expect(blocked.status).toBe(403);

    const existingEvent = await memberAgent.get(`/api/v1/events/${eventId}`);
    expect(existingEvent.status).toBe(200);
  });

  it('blocks deleting a role that is still assigned', async () => {
    const response = await ownerAgent.delete(
      `/api/v1/organizations/${organizationId}/roles/${roleId}`,
    );

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('ROLE_IN_USE');
  });

  it('removes the member and then deletes the unused role', async () => {
    const removal = await ownerAgent.delete(
      `/api/v1/organizations/${organizationId}/members/${memberId}`,
    );
    expect(removal.status).toBe(200);

    const deletion = await ownerAgent.delete(
      `/api/v1/organizations/${organizationId}/roles/${roleId}`,
    );
    expect(deletion.status).toBe(200);

    const roles = await ownerAgent.get(`/api/v1/organizations/${organizationId}/roles`);
    expect(roles.body.data.items).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ id: roleId })]),
    );
  });
});
