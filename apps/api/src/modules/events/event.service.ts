import type {
  AuthUser,
  CancelEventRequest,
  CreateEventRequest,
  EventCategory,
  EventDetail,
  EventStatus,
  PermissionKey,
  PublicEvent,
  PublicEventSummary,
  RoleKey,
  UpdateEventRequest,
} from '@event-platform/shared';
import { ROLE_PERMISSIONS } from '@event-platform/shared';
import { and, count, desc, eq, ilike, inArray, notInArray, or, sql } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '../../db/client';
import {
  attendances,
  auditLogs,
  eventCategories,
  eventSessions,
  eventStaff,
  eventStaffSessions,
  events,
  organizationMembers,
  organizations,
  registrations,
  users,
} from '../../db/schema';
import { AppError, ConflictError, NotFoundError } from '../../lib/app-error';
import {
  getOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization.service';
import { toEventSession, toEventSummary } from './event.mappers';

type EventRow = typeof events.$inferSelect;
type OrganizationRow = typeof organizations.$inferSelect;

export interface EventAccess {
  event: EventRow;
  categoryName: string | null;
  organization: OrganizationRow;
  membershipRoleKey: string;
  eventStaff: {
    id: string;
    roleKey: string;
    allSessions: boolean;
    sessionIds: string[];
  } | null;
  permissions: PermissionKey[];
}

export interface EventListQuery {
  status?: EventStatus | 'active';
  search?: string;
  categoryId?: string;
  page: number;
  limit: number;
}

export interface PublicEventListQuery {
  search?: string;
  category?: string;
  page: number;
  limit: number;
}

function toPublicOrganization(organization: OrganizationRow) {
  return {
    id: organization.id,
    name: organization.name,
    slug: organization.slug,
    logoUrl: organization.logoUrl,
    contactEmail: organization.contactEmail,
  };
}

function toPublicEventSummary(
  event: EventRow,
  categoryName: string | null,
  organization: OrganizationRow,
): PublicEventSummary {
  return {
    ...toEventSummary(event, categoryName),
    organization: toPublicOrganization(organization),
  };
}

function parseDate(value: string, field: string): Date {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new AppError(422, 'INVALID_DATE', `${field} tidak valid.`);
  }

  return date;
}

function optionalDate(value: string | null | undefined, field: string): Date | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  return parseDate(value, field);
}

function validateTimezone(timezone: string): void {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date());
  } catch {
    throw new AppError(422, 'INVALID_TIMEZONE', 'Zona waktu tidak valid.');
  }
}

function validateEventWindow(startsAt: Date, endsAt: Date): void {
  if (endsAt.getTime() <= startsAt.getTime()) {
    throw new AppError(422, 'INVALID_EVENT_TIME', 'Waktu selesai harus setelah waktu mulai.');
  }
}

function validateRegistrationWindow(opensAt: Date | null, closesAt: Date | null): void {
  if (opensAt && closesAt && closesAt.getTime() <= opensAt.getTime()) {
    throw new AppError(
      422,
      'INVALID_REGISTRATION_WINDOW',
      'Penutupan registrasi harus setelah pembukaan registrasi.',
    );
  }
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70);
}

export async function findAvailableEventSlug(name: string): Promise<string> {
  const base = slugify(name) || 'event';
  let candidate = base;

  for (let suffix = 2; suffix < 100; suffix += 1) {
    const rows = await db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.slug, candidate))
      .limit(1);

    if (rows.length === 0) {
      return candidate;
    }

    candidate = `${base}-${suffix}`;
  }

  return `${base}-${Date.now().toString(36)}`;
}

export async function findAvailableEventCode(slug: string): Promise<string> {
  const base = slug.replace(/-/g, '').slice(0, 12).toUpperCase() || 'EVENT';
  let candidate = base;

  for (let suffix = 2; suffix < 100; suffix += 1) {
    const rows = await db
      .select({ id: events.id })
      .from(events)
      .where(eq(events.eventCode, candidate))
      .limit(1);

    if (rows.length === 0) {
      return candidate;
    }

    candidate = `${base}${suffix}`;
  }

  return `${base}${Date.now().toString(36).toUpperCase()}`;
}

async function assertCategoryExists(categoryId: string | null | undefined): Promise<void> {
  if (!categoryId) {
    return;
  }

  const rows = await db
    .select({ id: eventCategories.id })
    .from(eventCategories)
    .where(eq(eventCategories.id, categoryId))
    .limit(1);

  if (rows.length === 0) {
    throw new AppError(422, 'INVALID_CATEGORY', 'Kategori event tidak ditemukan.');
  }
}

export function ensureOrganizationActive(status: OrganizationRow['status']): void {
  if (status === 'active') {
    return;
  }

  throw new AppError(
    403,
    status === 'suspended' ? 'ORGANIZATION_SUSPENDED' : 'ORGANIZATION_ARCHIVED',
    'Organisasi tidak aktif sehingga event tidak dapat diubah.',
  );
}

export function ensureEventWritable(access: EventAccess): void {
  ensureOrganizationActive(access.organization.status);

  if (access.event.status === 'cancelled' || access.event.status === 'archived') {
    throw new AppError(
      403,
      'EVENT_NOT_WRITABLE',
      'Event sudah dibatalkan atau diarsipkan dan tidak dapat diubah.',
    );
  }
}

function auditValues(input: {
  actorId: string | null;
  organizationId: string;
  entityType: string;
  entityId: string;
  action: string;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
  request?: Request;
}) {
  return {
    actorId: input.actorId,
    organizationId: input.organizationId,
    entityType: input.entityType,
    entityId: input.entityId,
    action: input.action,
    beforeData: input.beforeData ?? null,
    afterData: input.afterData ?? null,
    ip: input.request?.ip ?? null,
    userAgent: input.request?.get('user-agent') ?? null,
  };
}

export async function getEventAccess(userId: string, eventId: string): Promise<EventAccess | null> {
  const rows = await db
    .select({
      event: events,
      categoryName: eventCategories.name,
      organization: organizations,
    })
    .from(events)
    .leftJoin(eventCategories, eq(events.categoryId, eventCategories.id))
    .innerJoin(organizations, eq(events.organizationId, organizations.id))
    .where(eq(events.id, eventId))
    .limit(1);

  const row = rows[0];

  if (!row) {
    return null;
  }

  const organizationAccess = await getOrganizationAccess(userId, row.event.organizationId);

  if (!organizationAccess) {
    return null;
  }

  if (organizationAccess.membership.roleScope === 'organization') {
    return {
      event: row.event,
      categoryName: row.categoryName,
      organization: row.organization,
      membershipRoleKey: organizationAccess.membership.roleKey,
      eventStaff: null,
      permissions: organizationAccess.permissions,
    };
  }

  const staffRows = await db
    .select()
    .from(eventStaff)
    .where(and(eq(eventStaff.eventId, eventId), eq(eventStaff.userId, userId)))
    .limit(1);
  const staff = staffRows[0];

  if (!staff) {
    return null;
  }

  let sessionIds: string[] = [];

  if (!staff.allSessions) {
    const sessionRows = await db
      .select({ sessionId: eventStaffSessions.sessionId })
      .from(eventStaffSessions)
      .where(eq(eventStaffSessions.eventStaffId, staff.id));
    sessionIds = sessionRows.map((session) => session.sessionId);
  }

  return {
    event: row.event,
    categoryName: row.categoryName,
    organization: row.organization,
    membershipRoleKey: organizationAccess.membership.roleKey,
    eventStaff: {
      id: staff.id,
      roleKey: staff.roleKey,
      allSessions: staff.allSessions,
      sessionIds,
    },
    permissions: (ROLE_PERMISSIONS[staff.roleKey as RoleKey] ?? []) as PermissionKey[],
  };
}

async function buildEventDetail(access: EventAccess): Promise<EventDetail> {
  const sessionRows = await db
    .select({
      session: eventSessions,
      rsvpCount: sql<number>`(
        select count(*) from session_rsvps
        where session_rsvps.session_id = ${sql.raw('"event_sessions"."id"')}
          and session_rsvps.status = 'reserved'
      )`,
    })
    .from(eventSessions)
    .where(eq(eventSessions.eventId, access.event.id))
    .orderBy(eventSessions.sortOrder, eventSessions.startsAt);

  return {
    ...toEventSummary(access.event, access.categoryName, sessionRows.length),
    organization: toPublicOrganization(access.organization),
    permissions: access.permissions,
    sessions: sessionRows.map((row) => toEventSession(row.session, Number(row.rsvpCount))),
  };
}

export async function getEventDetailForUser(userId: string, eventId: string): Promise<EventDetail> {
  const access = await getEventAccess(userId, eventId);

  if (!access) {
    throw new NotFoundError('Event tidak ditemukan.');
  }

  return buildEventDetail(access);
}

export async function listOrganizationEvents(
  userId: string,
  access: OrganizationAccess,
  query: EventListQuery,
) {
  const conditions = [eq(events.organizationId, access.organization.id)];

  if (query.status === 'active') {
    conditions.push(notInArray(events.status, ['archived', 'cancelled', 'completed']));
  } else if (query.status) {
    conditions.push(eq(events.status, query.status));
  }
  if (query.categoryId) {
    conditions.push(eq(events.categoryId, query.categoryId));
  }
  if (query.search) {
    const pattern = `%${query.search}%`;
    conditions.push(or(ilike(events.name, pattern), ilike(events.description, pattern))!);
  }

  const canSeeAll = access.membership.roleScope === 'organization';

  if (!canSeeAll) {
    const staffEventIds = db
      .select({ eventId: eventStaff.eventId })
      .from(eventStaff)
      .where(eq(eventStaff.userId, userId));
    conditions.push(inArray(events.id, staffEventIds));
  }

  const where = and(...conditions);
  const offset = (query.page - 1) * query.limit;

  const [rows, totalRows] = await Promise.all([
    db
      .select({
        event: events,
        categoryName: eventCategories.name,
      })
      .from(events)
      .leftJoin(eventCategories, eq(events.categoryId, eventCategories.id))
      .where(where)
      .orderBy(desc(events.startsAt))
      .limit(query.limit)
      .offset(offset),
    db.select({ count: count() }).from(events).where(where),
  ]);

  const total = Number(totalRows[0]?.count ?? 0);

  return {
    items: rows.map((row) => toEventSummary(row.event, row.categoryName)),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

const ACTIVE_EVENT_STATUSES: EventStatus[] = ['draft', 'published', 'ongoing'];

async function countActiveEventsForOwner(ownerUserId: string): Promise<number> {
  // Count active events across organizations owned by this user.
  const rows = await db
    .select({ count: count() })
    .from(events)
    .innerJoin(organizations, eq(organizations.id, events.organizationId))
    .innerJoin(
      organizationMembers,
      and(
        eq(organizationMembers.organizationId, organizations.id),
        eq(organizationMembers.userId, ownerUserId),
        eq(organizationMembers.roleKey, 'org_owner'),
        eq(organizationMembers.status, 'active'),
      ),
    )
    .where(inArray(events.status, ACTIVE_EVENT_STATUSES));
  return Number(rows[0]?.count ?? 0);
}

export async function createEvent(
  actor: AuthUser,
  access: OrganizationAccess,
  input: CreateEventRequest,
  request?: Request,
): Promise<EventDetail> {
  ensureOrganizationActive(access.organization.status);

  await assertCategoryExists(input.categoryId);
  validateTimezone(input.timezone);

  const startsAt = parseDate(input.startsAt, 'Waktu mulai');
  const endsAt = parseDate(input.endsAt, 'Waktu selesai');
  validateEventWindow(startsAt, endsAt);

  const registrationOpensAt = optionalDate(input.registrationOpensAt, 'Pembukaan registrasi');
  const registrationClosesAt = optionalDate(input.registrationClosesAt, 'Penutupan registrasi');
  validateRegistrationWindow(registrationOpensAt, registrationClosesAt);

  const slug = await findAvailableEventSlug(input.name);
  const eventCode = await findAvailableEventCode(slug);

  const created = await db.transaction(async (tx) => {
    // Enforce active-event quota atomically (lock owner row) to prevent race.
    const ownerRows = await tx
      .select({
        userId: users.id,
        isSuperAdmin: users.isSuperAdmin,
        canCreateOrganization: users.canCreateOrganization,
        maxActiveEvents: users.maxActiveEvents,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(users.id, organizationMembers.userId))
      .where(
        and(
          eq(organizationMembers.organizationId, access.organization.id),
          eq(organizationMembers.roleKey, 'org_owner'),
          eq(organizationMembers.status, 'active'),
        ),
      )
      .limit(1)
      .for('update');
    const owner = ownerRows[0];
    if (owner && !owner.isSuperAdmin && owner.canCreateOrganization) {
      const limit = owner.maxActiveEvents; // null = unlimited
      if (limit !== null) {
        const effectiveLimit = Math.max(1, limit);
        const activeRows = await tx
          .select({ count: count() })
          .from(events)
          .innerJoin(organizations, eq(organizations.id, events.organizationId))
          .innerJoin(
            organizationMembers,
            and(
              eq(organizationMembers.organizationId, organizations.id),
              eq(organizationMembers.userId, owner.userId),
              eq(organizationMembers.roleKey, 'org_owner'),
              eq(organizationMembers.status, 'active'),
            ),
          )
          .where(inArray(events.status, ACTIVE_EVENT_STATUSES));
        const activeCount = Number(activeRows[0]?.count ?? 0);
        if (activeCount >= effectiveLimit) {
          throw new ConflictError(
            'ACTIVE_EVENT_LIMIT_REACHED',
            `Batas event aktif tercapai (${activeCount}/${effectiveLimit}). Arsipkan/selesaikan event lain atau minta admin menambah kuota.`,
          );
        }
      }
    }

    const rows = await tx
      .insert(events)
      .values({
        organizationId: access.organization.id,
        categoryId: input.categoryId ?? null,
        name: input.name,
        slug,
        description: input.description ?? null,
        posterUrl: input.posterUrl ?? null,
        locationType: input.locationType,
        locationName: input.locationName ?? null,
        address: input.address ?? null,
        onlineUrl: input.onlineUrl ?? null,
        timezone: input.timezone,
        startsAt,
        endsAt,
        capacity: input.capacity ?? null,
        registrationType: input.registrationType,
        registrationApprovalMode: input.registrationApprovalMode,
        sessionRsvpEnabled: input.sessionRsvpEnabled,
        visibility: input.visibility,
        status: 'draft',
        registrationOpensAt,
        registrationClosesAt,
        eventCode,
        createdBy: actor.id,
      })
      .returning();
    const event = rows[0];

    if (!event) {
      throw new Error('Gagal membuat event.');
    }

    await tx.insert(auditLogs).values(
      auditValues({
        actorId: actor.id,
        organizationId: access.organization.id,
        entityType: 'event',
        entityId: event.id,
        action: 'event.create',
        afterData: {
          name: event.name,
          slug: event.slug,
          status: event.status,
          visibility: event.visibility,
        },
        request,
      }),
    );

    return event;
  });

  return getEventDetailForUser(actor.id, created.id);
}

export async function updateEvent(
  actor: AuthUser,
  access: EventAccess,
  input: UpdateEventRequest,
  request?: Request,
): Promise<EventDetail> {
  ensureEventWritable(access);

  if (input.categoryId !== undefined) {
    await assertCategoryExists(input.categoryId);
  }
  if (input.timezone !== undefined) {
    validateTimezone(input.timezone);
  }

  const startsAt =
    input.startsAt !== undefined ? parseDate(input.startsAt, 'Waktu mulai') : access.event.startsAt;
  const endsAt =
    input.endsAt !== undefined ? parseDate(input.endsAt, 'Waktu selesai') : access.event.endsAt;
  validateEventWindow(startsAt, endsAt);

  const registrationOpensAt =
    input.registrationOpensAt !== undefined
      ? optionalDate(input.registrationOpensAt, 'Pembukaan registrasi')
      : access.event.registrationOpensAt;
  const registrationClosesAt =
    input.registrationClosesAt !== undefined
      ? optionalDate(input.registrationClosesAt, 'Penutupan registrasi')
      : access.event.registrationClosesAt;
  validateRegistrationWindow(registrationOpensAt, registrationClosesAt);

  const update: Partial<EventRow> = {
    startsAt,
    endsAt,
    registrationOpensAt,
    registrationClosesAt,
    updatedAt: new Date(),
  };

  if (input.name !== undefined) update.name = input.name;
  if (input.categoryId !== undefined) update.categoryId = input.categoryId;
  if (input.description !== undefined) update.description = input.description;
  if (input.posterUrl !== undefined) update.posterUrl = input.posterUrl;
  if (input.locationType !== undefined) update.locationType = input.locationType;
  if (input.locationName !== undefined) update.locationName = input.locationName;
  if (input.address !== undefined) update.address = input.address;
  if (input.onlineUrl !== undefined) update.onlineUrl = input.onlineUrl;
  if (input.timezone !== undefined) update.timezone = input.timezone;
  if (input.capacity !== undefined) update.capacity = input.capacity;
  if (input.registrationType !== undefined) update.registrationType = input.registrationType;
  if (input.registrationApprovalMode !== undefined) {
    update.registrationApprovalMode = input.registrationApprovalMode;
  }
  if (input.sessionRsvpEnabled !== undefined) {
    update.sessionRsvpEnabled = input.sessionRsvpEnabled;
  }
  if (input.visibility !== undefined) update.visibility = input.visibility;

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(events)
      .set(update)
      .where(eq(events.id, access.event.id))
      .returning();
    const event = rows[0];

    if (!event) {
      throw new NotFoundError('Event tidak ditemukan.');
    }

    await tx.insert(auditLogs).values(
      auditValues({
        actorId: actor.id,
        organizationId: event.organizationId,
        entityType: 'event',
        entityId: event.id,
        action: 'event.update',
        beforeData: {
          name: access.event.name,
          status: access.event.status,
          startsAt: access.event.startsAt.toISOString(),
          endsAt: access.event.endsAt.toISOString(),
          visibility: access.event.visibility,
        },
        afterData: {
          name: event.name,
          status: event.status,
          startsAt: event.startsAt.toISOString(),
          endsAt: event.endsAt.toISOString(),
          visibility: event.visibility,
        },
        request,
      }),
    );

    return event;
  });

  return getEventDetailForUser(actor.id, updated.id);
}

export async function publishEvent(
  actor: AuthUser,
  access: EventAccess,
  request?: Request,
): Promise<EventDetail> {
  ensureOrganizationActive(access.organization.status);

  if (access.event.status !== 'draft') {
    throw new ConflictError('EVENT_NOT_DRAFT', 'Hanya event draft yang dapat dipublish.');
  }

  const sessionRows = await db
    .select({ id: eventSessions.id })
    .from(eventSessions)
    .where(
      and(
        eq(eventSessions.eventId, access.event.id),
        inArray(eventSessions.status, ['scheduled', 'completed']),
      ),
    );

  if (sessionRows.length === 0) {
    throw new ConflictError(
      'EVENT_REQUIRES_SESSION',
      'Tambahkan minimal satu sesi sebelum mempublish event.',
    );
  }

  const now = new Date();
  if (access.event.endsAt.getTime() <= now.getTime()) {
    throw new ConflictError('EVENT_ENDED', 'Event sudah berakhir dan tidak dapat dipublish.');
  }

  const nextStatus = access.event.startsAt.getTime() <= now.getTime() ? 'ongoing' : 'published';

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(events)
      .set({
        status: nextStatus,
        publishedAt: access.event.publishedAt ?? now,
        updatedAt: now,
      })
      .where(eq(events.id, access.event.id))
      .returning();
    const event = rows[0];

    if (!event) {
      throw new NotFoundError('Event tidak ditemukan.');
    }

    await tx.insert(auditLogs).values(
      auditValues({
        actorId: actor.id,
        organizationId: event.organizationId,
        entityType: 'event',
        entityId: event.id,
        action: 'event.publish',
        beforeData: { status: access.event.status },
        afterData: { status: event.status },
        request,
      }),
    );

    return event;
  });

  return getEventDetailForUser(actor.id, updated.id);
}

export async function unpublishEvent(
  actor: AuthUser,
  access: EventAccess,
  request?: Request,
): Promise<EventDetail> {
  ensureOrganizationActive(access.organization.status);

  if (access.event.status !== 'published') {
    throw new ConflictError(
      'EVENT_NOT_PUBLISHED',
      'Hanya event berstatus published yang dapat di-unpublish.',
    );
  }

  const registrationRows = await db
    .select({ count: count() })
    .from(registrations)
    .where(
      and(
        eq(registrations.eventId, access.event.id),
        inArray(registrations.status, ['pending', 'confirmed']),
      ),
    );

  if (Number(registrationRows[0]?.count ?? 0) > 0) {
    throw new ConflictError(
      'EVENT_HAS_REGISTRATIONS',
      'Event yang sudah memiliki registrasi tidak dapat di-unpublish.',
    );
  }

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(events)
      .set({ status: 'draft', publishedAt: null, updatedAt: new Date() })
      .where(eq(events.id, access.event.id))
      .returning();
    const event = rows[0];

    if (!event) {
      throw new NotFoundError('Event tidak ditemukan.');
    }

    await tx.insert(auditLogs).values(
      auditValues({
        actorId: actor.id,
        organizationId: event.organizationId,
        entityType: 'event',
        entityId: event.id,
        action: 'event.unpublish',
        beforeData: { status: 'published' },
        afterData: { status: 'draft' },
        request,
      }),
    );

    return event;
  });

  return getEventDetailForUser(actor.id, updated.id);
}

export async function cancelEvent(
  actor: AuthUser,
  access: EventAccess,
  input: CancelEventRequest,
  request?: Request,
): Promise<EventDetail> {
  ensureOrganizationActive(access.organization.status);

  if (access.event.status !== 'published' && access.event.status !== 'ongoing') {
    throw new ConflictError(
      'EVENT_NOT_CANCELLABLE',
      'Event hanya dapat dibatalkan saat published atau ongoing.',
    );
  }

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(events)
      .set({
        status: 'cancelled',
        cancelledAt: new Date(),
        cancelReason: input.reason,
        updatedAt: new Date(),
      })
      .where(eq(events.id, access.event.id))
      .returning();
    const event = rows[0];

    if (!event) {
      throw new NotFoundError('Event tidak ditemukan.');
    }

    await tx.insert(auditLogs).values(
      auditValues({
        actorId: actor.id,
        organizationId: event.organizationId,
        entityType: 'event',
        entityId: event.id,
        action: 'event.cancel',
        beforeData: { status: access.event.status },
        afterData: { status: event.status, reason: input.reason },
        request,
      }),
    );

    return event;
  });

  return getEventDetailForUser(actor.id, updated.id);
}

export async function archiveEvent(
  actor: AuthUser,
  access: EventAccess,
  request?: Request,
): Promise<EventDetail> {
  ensureOrganizationActive(access.organization.status);

  if (access.event.status === 'published' || access.event.status === 'ongoing') {
    throw new ConflictError(
      'EVENT_STILL_ACTIVE',
      'Batalkan event terlebih dahulu sebelum mengarsipkannya.',
    );
  }
  if (access.event.status === 'archived') {
    throw new ConflictError('EVENT_ARCHIVED', 'Event sudah diarsipkan.');
  }

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(events)
      .set({ status: 'archived', archivedAt: new Date(), updatedAt: new Date() })
      .where(eq(events.id, access.event.id))
      .returning();
    const event = rows[0];

    if (!event) {
      throw new NotFoundError('Event tidak ditemukan.');
    }

    await tx.insert(auditLogs).values(
      auditValues({
        actorId: actor.id,
        organizationId: event.organizationId,
        entityType: 'event',
        entityId: event.id,
        action: 'event.archive',
        beforeData: { status: access.event.status },
        afterData: { status: event.status },
        request,
      }),
    );

    return event;
  });

  return getEventDetailForUser(actor.id, updated.id);
}

export async function unarchiveEvent(
  actor: AuthUser,
  access: EventAccess,
  request?: Request,
): Promise<EventDetail> {
  ensureOrganizationActive(access.organization.status);

  if (access.event.status !== 'archived') {
    throw new ConflictError('EVENT_NOT_ARCHIVED', 'Event belum diarsipkan.');
  }

  const updated = await db.transaction(async (tx) => {
    const rows = await tx
      .update(events)
      .set({ status: 'draft', archivedAt: null, updatedAt: new Date() })
      .where(eq(events.id, access.event.id))
      .returning();
    const event = rows[0];

    if (!event) {
      throw new NotFoundError('Event tidak ditemukan.');
    }

    await tx.insert(auditLogs).values(
      auditValues({
        actorId: actor.id,
        organizationId: event.organizationId,
        entityType: 'event',
        entityId: event.id,
        action: 'event.unarchive',
        beforeData: { status: 'archived' },
        afterData: { status: event.status },
        request,
      }),
    );

    return event;
  });

  return getEventDetailForUser(actor.id, updated.id);
}

export async function deleteEvent(
  actor: AuthUser,
  access: EventAccess,
  reason: string,
  request?: Request,
): Promise<void> {
  ensureOrganizationActive(access.organization.status);

  const sessionRows = await db
    .select({ id: eventSessions.id })
    .from(eventSessions)
    .where(eq(eventSessions.eventId, access.event.id));
  const sessionIds = sessionRows.map((session) => session.id);

  const [registrationRows, attendanceRows] = await Promise.all([
    db
      .select({ count: count() })
      .from(registrations)
      .where(eq(registrations.eventId, access.event.id)),
    sessionIds.length > 0
      ? db
          .select({ count: count() })
          .from(attendances)
          .where(inArray(attendances.sessionId, sessionIds))
      : Promise.resolve([{ count: 0 }]),
  ]);

  await db.transaction(async (tx) => {
    if (sessionIds.length > 0) {
      await tx.delete(attendances).where(inArray(attendances.sessionId, sessionIds));
    }

    await tx.delete(events).where(eq(events.id, access.event.id));

    await tx.insert(auditLogs).values(
      auditValues({
        actorId: actor.id,
        organizationId: access.event.organizationId,
        entityType: 'event',
        entityId: access.event.id,
        action: 'event.delete',
        beforeData: {
          name: access.event.name,
          slug: access.event.slug,
          status: access.event.status,
          sessions: sessionIds.length,
          registrations: Number(registrationRows[0]?.count ?? 0),
          attendances: Number(attendanceRows[0]?.count ?? 0),
          reason,
        },
        afterData: { deleted: true },
        request,
      }),
    );
  });
}

export async function listPublicCategories(): Promise<EventCategory[]> {
  const rows = await db
    .select({
      id: eventCategories.id,
      name: eventCategories.name,
      slug: eventCategories.slug,
    })
    .from(eventCategories)
    .where(eq(eventCategories.isActive, true))
    .orderBy(eventCategories.name);

  return rows;
}

export async function listPublicEvents(query: PublicEventListQuery) {
  const conditions = [
    eq(events.visibility, 'public'),
    inArray(events.status, ['published', 'ongoing']),
    eq(organizations.status, 'active'),
  ];

  if (query.search) {
    const pattern = `%${query.search}%`;
    conditions.push(or(ilike(events.name, pattern), ilike(events.description, pattern))!);
  }

  if (query.category) {
    const categoryRows = await db
      .select({ id: eventCategories.id })
      .from(eventCategories)
      .where(eq(eventCategories.slug, query.category))
      .limit(1);
    const category = categoryRows[0];

    if (!category) {
      return {
        items: [],
        meta: {
          page: query.page,
          limit: query.limit,
          total: 0,
          totalPages: 0,
        },
      };
    }

    conditions.push(eq(events.categoryId, category.id));
  }

  const where = and(...conditions);
  const offset = (query.page - 1) * query.limit;

  const [rows, totalRows] = await Promise.all([
    db
      .select({
        event: events,
        categoryName: eventCategories.name,
        organization: organizations,
      })
      .from(events)
      .leftJoin(eventCategories, eq(events.categoryId, eventCategories.id))
      .innerJoin(organizations, eq(events.organizationId, organizations.id))
      .where(where)
      .orderBy(events.startsAt)
      .limit(query.limit)
      .offset(offset),
    db
      .select({ count: count() })
      .from(events)
      .innerJoin(organizations, eq(events.organizationId, organizations.id))
      .where(where),
  ]);

  const total = Number(totalRows[0]?.count ?? 0);

  return {
    items: rows.map((row) => toPublicEventSummary(row.event, row.categoryName, row.organization)),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getPublicEventBySlug(slug: string): Promise<PublicEvent> {
  const rows = await db
    .select({
      event: events,
      categoryName: eventCategories.name,
      organization: organizations,
    })
    .from(events)
    .leftJoin(eventCategories, eq(events.categoryId, eventCategories.id))
    .innerJoin(organizations, eq(events.organizationId, organizations.id))
    .where(
      and(
        eq(events.slug, slug),
        inArray(events.visibility, ['public', 'unlisted']),
        inArray(events.status, ['published', 'ongoing', 'completed', 'cancelled']),
        eq(organizations.status, 'active'),
      ),
    )
    .limit(1);

  const row = rows[0];

  if (!row) {
    throw new NotFoundError('Event tidak ditemukan.');
  }

  const sessionRows = await db
    .select({
      session: eventSessions,
      rsvpCount: sql<number>`(
        select count(*) from session_rsvps
        where session_rsvps.session_id = ${sql.raw('"event_sessions"."id"')}
          and session_rsvps.status = 'reserved'
      )`,
    })
    .from(eventSessions)
    .where(
      and(
        eq(eventSessions.eventId, row.event.id),
        inArray(eventSessions.status, ['scheduled', 'completed', 'cancelled']),
      ),
    )
    .orderBy(eventSessions.sortOrder, eventSessions.startsAt);

  const registrationCountRows = await db
    .select({ count: count() })
    .from(registrations)
    .where(
      and(
        eq(registrations.eventId, row.event.id),
        inArray(registrations.status, ['pending', 'confirmed']),
      ),
    );
  const registeredCount = Number(registrationCountRows[0]?.count ?? 0);
  const now = new Date();

  let open = false;
  let state = 'closed';
  let message = 'Registrasi belum dibuka.';

  if (row.event.status === 'cancelled') {
    state = 'cancelled';
    message = 'Event ini telah dibatalkan.';
  } else if (row.event.status === 'completed') {
    state = 'completed';
    message = 'Event sudah selesai.';
  } else if (row.event.registrationType === 'closed') {
    state = 'closed';
    message = 'Registrasi hanya dilakukan melalui penyelenggara.';
  } else if (
    row.event.registrationOpensAt &&
    row.event.registrationOpensAt.getTime() > now.getTime()
  ) {
    state = 'not_open';
    message = 'Registrasi belum dibuka.';
  } else if (
    row.event.registrationClosesAt &&
    row.event.registrationClosesAt.getTime() < now.getTime()
  ) {
    state = 'closed';
    message = 'Periode registrasi sudah ditutup.';
  } else if (row.event.capacity !== null && registeredCount >= row.event.capacity) {
    open = true;
    state = 'waitlist';
    message = 'Kuota peserta sudah penuh. Pendaftaran akan masuk daftar tunggu.';
  } else if (row.event.status === 'published' || row.event.status === 'ongoing') {
    open = true;
    state = 'open';
    message = 'Registrasi dibuka.';
  }

  return {
    ...toPublicEventSummary(row.event, row.categoryName, row.organization),
    sessions: sessionRows.map((row) => toEventSession(row.session, Number(row.rsvpCount))),
    registration: {
      open,
      state,
      message,
      registeredCount,
      capacity: row.event.capacity,
      opensAt: row.event.registrationOpensAt?.toISOString() ?? null,
      closesAt: row.event.registrationClosesAt?.toISOString() ?? null,
    },
  };
}

// Ekspor helper untuk test/job.
export function eventAuditValues(input: {
  actorId: string | null;
  organizationId: string;
  entityType: string;
  entityId: string;
  action: string;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
  request?: Request;
}) {
  return auditValues(input);
}

export function eventStatusAuditValues(
  event: Pick<EventRow, 'id' | 'organizationId' | 'status'>,
  action: string,
) {
  return auditValues({
    actorId: null,
    organizationId: event.organizationId,
    entityType: 'event',
    entityId: event.id,
    action,
    afterData: { status: event.status },
  });
}
