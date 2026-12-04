import type { GlobalSearchResult } from '@event-platform/shared';
import { ROLE_KEYS } from '@event-platform/shared';
import { and, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import {
  eventStaff,
  events,
  organizationMembers,
  organizations,
  participants,
  registrations,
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
    })
    .from(organizationMembers)
    .innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id))
    .where(and(eq(organizationMembers.userId, userId), eq(organizationMembers.status, 'active')));

  const managerOrganizationIds = membershipRows
    .filter((row) => row.roleKey === ROLE_KEYS.ORG_OWNER || row.roleKey === ROLE_KEYS.ORG_MANAGER)
    .map((row) => row.organizationId);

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
          membershipRows
            .filter((row) => row.name.toLowerCase().includes(query.toLowerCase()))
            .slice(0, 5)
            .map((row) => ({
              id: row.organizationId,
              name: row.name,
              slug: row.slug,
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
              managerOrganizationIds.length > 0
                ? or(
                    inArray(events.organizationId, managerOrganizationIds),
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
      managerOrganizationIds,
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
  managerOrganizationIds: string[];
  staffRows: Array<{ eventId: string; roleKey: string }>;
}) {
  let eventIds: string[] = [];

  if (input.isSuperAdmin) {
    const rows = await db.select({ id: events.id }).from(events);
    eventIds = rows.map((row) => row.id);
  } else {
    const managerEvents =
      input.managerOrganizationIds.length > 0
        ? await db
            .select({ id: events.id })
            .from(events)
            .where(inArray(events.organizationId, input.managerOrganizationIds))
        : [];
    const staffEvents = input.staffRows
      .filter((row) => row.roleKey === ROLE_KEYS.EVENT_STAFF)
      .map((row) => row.eventId);
    eventIds = [...new Set([...managerEvents.map((row) => row.id), ...staffEvents])];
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
