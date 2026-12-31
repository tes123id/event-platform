import type {
  AdminEventDetail,
  AdminEventRow,
  AdminEventsQuery,
  AdminOrganizationRow,
  AdminOrganizationsQuery,
} from '@event-platform/shared';
import { and, count, desc, eq, ilike, or, sql } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '../../db/client';
import { auditLogs, eventCategories, events, organizations } from '../../db/schema';
import { ConflictError, NotFoundError } from '../../lib/app-error';

export async function listAdminOrganizations(query: AdminOrganizationsQuery) {
  const conditions = [];

  if (query.status) {
    conditions.push(eq(organizations.status, query.status));
  }

  if (query.search) {
    const pattern = `%${query.search}%`;
    conditions.push(
      or(ilike(organizations.name, pattern), sql`${organizations.slug}::text ILIKE ${pattern}`)!,
    );
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (query.page - 1) * query.limit;

  const [rows, totalRows] = await Promise.all([
    db
      .select({
        id: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
        status: organizations.status,
        contactEmail: organizations.contactEmail,
        createdAt: organizations.createdAt,
        memberCount: sql<number>`(
          select count(*) from organization_members om
          where om.organization_id = ${sql.raw('"organizations"."id"')} and om.status = 'active'
        )`,
        eventCount: sql<number>`(
          select count(*) from events e
          where e.organization_id = ${sql.raw('"organizations"."id"')}
        )`,
        registrationCount: sql<number>`(
          select count(*) from registrations r
          join events e on e.id = r.event_id
          where e.organization_id = ${sql.raw('"organizations"."id"')}
        )`,
      })
      .from(organizations)
      .where(where)
      .orderBy(desc(organizations.createdAt))
      .limit(query.limit)
      .offset(offset),
    db.select({ count: count() }).from(organizations).where(where),
  ]);

  const total = Number(totalRows[0]?.count ?? 0);
  const items: AdminOrganizationRow[] = rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    contactEmail: row.contactEmail,
    createdAt: row.createdAt.toISOString(),
    memberCount: Number(row.memberCount),
    eventCount: Number(row.eventCount),
    registrationCount: Number(row.registrationCount),
  }));

  return {
    items,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function moderateOrganization(
  actorId: string,
  organizationId: string,
  action: 'suspend' | 'reactivate',
  reason: string | undefined,
  request: Request,
): Promise<AdminOrganizationRow> {
  const rows = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  const organization = rows[0];

  if (!organization) {
    throw new NotFoundError('Organisasi tidak ditemukan.');
  }

  if (action === 'suspend' && organization.status !== 'active') {
    throw new ConflictError(
      'INVALID_STATUS_TRANSITION',
      'Hanya organisasi aktif yang dapat ditangguhkan.',
    );
  }
  if (action === 'reactivate' && organization.status !== 'suspended') {
    throw new ConflictError(
      'INVALID_STATUS_TRANSITION',
      'Hanya organisasi yang ditangguhkan yang dapat diaktifkan kembali.',
    );
  }

  const status = action === 'suspend' ? 'suspended' : 'active';
  const updated = await db.transaction(async (tx) => {
    const updatedRows = await tx
      .update(organizations)
      .set({ status, updatedAt: new Date() })
      .where(eq(organizations.id, organizationId))
      .returning();
    const next = updatedRows[0];

    if (!next) {
      throw new Error('Gagal memperbarui organisasi.');
    }

    await tx.insert(auditLogs).values({
      actorId,
      organizationId,
      entityType: 'organization',
      entityId: organizationId,
      action: `organization.${action}`,
      beforeData: { status: organization.status },
      afterData: { status, reason: reason ?? null },
      ip: request.ip ?? null,
      userAgent: request.get('user-agent') ?? null,
    });

    return next;
  });

  return {
    id: updated.id,
    name: updated.name,
    slug: updated.slug,
    status: updated.status,
    contactEmail: updated.contactEmail,
    createdAt: updated.createdAt.toISOString(),
    memberCount: 0,
    eventCount: 0,
    registrationCount: 0,
  };
}

export async function listAdminEvents(query: AdminEventsQuery) {
  const conditions = [];

  if (query.status) {
    conditions.push(eq(events.status, query.status));
  }
  if (query.organizationId) {
    conditions.push(eq(events.organizationId, query.organizationId));
  }
  if (query.search) {
    const pattern = `%${query.search}%`;
    conditions.push(
      or(
        ilike(events.name, pattern),
        ilike(events.slug, pattern),
        ilike(organizations.name, pattern),
      )!,
    );
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (query.page - 1) * query.limit;

  const [rows, totalRows] = await Promise.all([
    db
      .select({
        id: events.id,
        name: events.name,
        slug: events.slug,
        status: events.status,
        visibility: events.visibility,
        startsAt: events.startsAt,
        endsAt: events.endsAt,
        timezone: events.timezone,
        organization: {
          id: organizations.id,
          name: organizations.name,
          slug: organizations.slug,
        },
        registrations: sql<number>`(
          select count(*) from registrations r
          where r.event_id = ${sql.raw('"events"."id"')}
        )`,
        confirmed: sql<number>`(
          select count(*) from registrations r
          where r.event_id = ${sql.raw('"events"."id"')} and r.status = 'confirmed'
        )`,
        checkedIn: sql<number>`(
          select count(distinct a.registration_id)
          from attendances a
          join event_sessions es on es.id = a.session_id
          where es.event_id = ${sql.raw('"events"."id"')} and a.revoked_at is null
        )`,
      })
      .from(events)
      .innerJoin(organizations, eq(events.organizationId, organizations.id))
      .where(where)
      .orderBy(desc(events.startsAt))
      .limit(query.limit)
      .offset(offset),
    db
      .select({ count: count() })
      .from(events)
      .innerJoin(organizations, eq(events.organizationId, organizations.id))
      .where(where),
  ]);

  const total = Number(totalRows[0]?.count ?? 0);
  const items: AdminEventRow[] = rows.map((row) => ({
    ...row,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    registrations: Number(row.registrations),
    confirmed: Number(row.confirmed),
    checkedIn: Number(row.checkedIn),
  }));

  return {
    items,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getAdminEvent(eventId: string): Promise<AdminEventDetail> {
  const rows = await db
    .select({
      id: events.id,
      name: events.name,
      slug: events.slug,
      description: events.description,
      posterUrl: events.posterUrl,
      categoryName: eventCategories.name,
      status: events.status,
      visibility: events.visibility,
      locationType: events.locationType,
      locationName: events.locationName,
      address: events.address,
      onlineUrl: events.onlineUrl,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timezone: events.timezone,
      capacity: events.capacity,
      registrationType: events.registrationType,
      registrationApprovalMode: events.registrationApprovalMode,
      registrationOpensAt: events.registrationOpensAt,
      registrationClosesAt: events.registrationClosesAt,
      publishedAt: events.publishedAt,
      cancelledAt: events.cancelledAt,
      cancelReason: events.cancelReason,
      archivedAt: events.archivedAt,
      createdAt: events.createdAt,
      updatedAt: events.updatedAt,
      organization: {
        id: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
        logoUrl: organizations.logoUrl,
        contactEmail: organizations.contactEmail,
      },
      registrations: sql<number>`(
        select count(*) from registrations r
        where r.event_id = ${sql.raw('"events"."id"')}
      )`,
      confirmed: sql<number>`(
        select count(*) from registrations r
        where r.event_id = ${sql.raw('"events"."id"')} and r.status = 'confirmed'
      )`,
      checkedIn: sql<number>`(
        select count(distinct a.registration_id)
        from attendances a
        join event_sessions es on es.id = a.session_id
        where es.event_id = ${sql.raw('"events"."id"')} and a.revoked_at is null
      )`,
      sessionCount: sql<number>`(
        select count(*) from event_sessions es
        where es.event_id = ${sql.raw('"events"."id"')}
      )`,
    })
    .from(events)
    .leftJoin(eventCategories, eq(events.categoryId, eventCategories.id))
    .innerJoin(organizations, eq(events.organizationId, organizations.id))
    .where(eq(events.id, eventId))
    .limit(1);

  const row = rows[0];

  if (!row) {
    throw new NotFoundError('Event tidak ditemukan.');
  }

  return {
    ...row,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    registrationOpensAt: row.registrationOpensAt?.toISOString() ?? null,
    registrationClosesAt: row.registrationClosesAt?.toISOString() ?? null,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    registrations: Number(row.registrations),
    confirmed: Number(row.confirmed),
    checkedIn: Number(row.checkedIn),
    sessionCount: Number(row.sessionCount),
  };
}
