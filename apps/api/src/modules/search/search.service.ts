import type { GlobalSearchResult, PermissionKey, RoleKey } from '@event-platform/shared';
import { PERMISSION_KEYS, ROLE_KEYS, ROLE_PERMISSIONS } from '@event-platform/shared';
import { and, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import {
  eventStaff,
  events,
  organizationMembers,
  organizations,
  participants,
  registrations,
  rolePermissions,
  roles,
  users,
} from '../../db/schema';

export async function globalSearch(
  userId: string,
  query: string,
  isSuperAdmin: boolean,
): Promise<GlobalSearchResult> {
  const pattern = `%${query}%`;
  const membershipRows = await db
    .select({
      organizationId: organizations.id,
      name: organizations.name,
      slug: organizations.slug,
      roleKey: organizationMembers.roleKey,
      roleScope: roles.scope,
      roleIsSystem: roles.isSystem,
      permissionKey: rolePermissions.permissionKey,
    })
    .from(organizationMembers)
    .innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id))
    .innerJoin(roles, eq(roles.key, organizationMembers.roleKey))
    .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
    .where(and(eq(organizationMembers.userId, userId), eq(organizationMembers.status, 'active')));

  const membershipMap = new Map<
    string,
    {
      organizationId: string;
      name: string;
      slug: string;
      roleKey: string;
      roleScope: string;
      roleIsSystem: boolean;
      permissions: Set<string>;
    }
  >();

  for (const row of membershipRows) {
    const current = membershipMap.get(row.organizationId) ?? {
      organizationId: row.organizationId,
      name: row.name,
      slug: row.slug,
      roleKey: row.roleKey,
      roleScope: row.roleScope,
      roleIsSystem: row.roleIsSystem,
      permissions: new Set<string>(),
    };

    if (row.permissionKey) {
      current.permissions.add(row.permissionKey);
    }

    membershipMap.set(row.organizationId, current);
  }

  const memberships = [...membershipMap.values()];
  const eventOrganizationIds = memberships
    .filter((membership) => membership.roleScope === 'organization')
    .map((membership) => membership.organizationId);
  const participantPermissionKeys: PermissionKey[] = [
    PERMISSION_KEYS.PARTICIPANT_MANAGE,
    PERMISSION_KEYS.PARTICIPANT_MERGE,
    PERMISSION_KEYS.REGISTRATION_MANAGE,
    PERMISSION_KEYS.REGISTRATION_APPROVE,
    PERMISSION_KEYS.REPORT_VIEW,
    PERMISSION_KEYS.ATTENDANCE_SCAN,
    PERMISSION_KEYS.ATTENDANCE_MANUAL,
    PERMISSION_KEYS.ATTENDANCE_CORRECT,
    PERMISSION_KEYS.CERTIFICATE_MANAGE,
    PERMISSION_KEYS.ANNOUNCEMENT_MANAGE,
  ];
  const participantOrganizationIds = memberships
    .filter((membership) => {
      if (membership.roleScope !== 'organization') {
        return false;
      }

      const permissions: readonly string[] = membership.roleIsSystem
        ? ((ROLE_PERMISSIONS[membership.roleKey as RoleKey] ?? []) as PermissionKey[])
        : [...membership.permissions];

      return participantPermissionKeys.some((permission) => permissions.includes(permission));
    })
    .map((membership) => membership.organizationId);

  const staffRows = await db
    .select({ eventId: eventStaff.eventId, roleKey: eventStaff.roleKey })
    .from(eventStaff)
    .where(eq(eventStaff.userId, userId));
  const staffEventIds = staffRows.map((row) => row.eventId);

  const [organizationResults, eventResults, participantResults, userResults] = await Promise.all([
    isSuperAdmin
      ? db
          .select({ id: organizations.id, name: organizations.name, slug: organizations.slug })
          .from(organizations)
          .where(ilike(organizations.name, pattern))
          .limit(5)
      : Promise.resolve(
          memberships
            .filter((membership) => membership.name.toLowerCase().includes(query.toLowerCase()))
            .slice(0, 5)
            .map((membership) => ({
              id: membership.organizationId,
              name: membership.name,
              slug: membership.slug,
            })),
        ),
    db
      .select({
        id: events.id,
        name: events.name,
        slug: events.slug,
        status: events.status,
        startsAt: events.startsAt,
        timezone: events.timezone,
        organizationName: organizations.name,
      })
      .from(events)
      .innerJoin(organizations, eq(events.organizationId, organizations.id))
      .where(
        isSuperAdmin
          ? or(ilike(events.name, pattern), ilike(events.slug, pattern))
          : and(
              or(ilike(events.name, pattern), ilike(events.slug, pattern)),
              eventOrganizationIds.length > 0
                ? or(
                    inArray(events.organizationId, eventOrganizationIds),
                    staffEventIds.length > 0 ? inArray(events.id, staffEventIds) : sql`false`,
                  )
                : staffEventIds.length > 0
                  ? inArray(events.id, staffEventIds)
                  : sql`false`,
            ),
      )
      .limit(5),
    getParticipantResults({
      userId,
      pattern,
      isSuperAdmin,
      participantOrganizationIds,
      staffRows,
    }),
    isSuperAdmin
      ? db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
            status: users.status,
          })
          .from(users)
          .where(or(ilike(users.name, pattern), sql`${users.email}::text ILIKE ${pattern}`))
          .limit(5)
      : Promise.resolve([]),
  ]);

  return {
    organizations: organizationResults,
    events: eventResults.map((row) => ({
      ...row,
      startsAt: row.startsAt.toISOString(),
    })),
    participants: participantResults,
    users: userResults,
  };
}

async function getParticipantResults(input: {
  userId: string;
  pattern: string;
  isSuperAdmin: boolean;
  participantOrganizationIds: string[];
  staffRows: Array<{ eventId: string; roleKey: string }>;
}) {
  let eventIds: string[] = [];

  if (input.isSuperAdmin) {
    const rows = await db.select({ id: events.id }).from(events);
    eventIds = rows.map((row) => row.id);
  } else {
    const participantEvents =
      input.participantOrganizationIds.length > 0
        ? await db
            .select({ id: events.id })
            .from(events)
            .where(inArray(events.organizationId, input.participantOrganizationIds))
        : [];
    const staffEvents = input.staffRows
      .filter((row) => row.roleKey === ROLE_KEYS.EVENT_STAFF)
      .map((row) => row.eventId);
    eventIds = [...new Set([...participantEvents.map((row) => row.id), ...staffEvents])];
  }

  if (eventIds.length === 0) {
    return [];
  }

  const rows = await db
    .select({
      registrationId: registrations.id,
      participantId: participants.id,
      participantName: participants.name,
      participantEmail: participants.email,
      registrationNumber: registrations.registrationNumber,
      eventId: events.id,
      eventName: events.name,
    })
    .from(registrations)
    .innerJoin(participants, eq(registrations.participantId, participants.id))
    .innerJoin(events, eq(registrations.eventId, events.id))
    .where(
      and(
        inArray(registrations.eventId, eventIds),
        or(
          ilike(participants.name, input.pattern),
          sql`${participants.email}::text ILIKE ${input.pattern}`,
          ilike(registrations.registrationNumber, input.pattern),
        ),
      ),
    )
    .limit(5);

  return rows;
}
