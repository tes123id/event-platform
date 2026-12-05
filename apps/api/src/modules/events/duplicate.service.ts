import type { AuthUser } from '@event-platform/shared';
import { eq } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '../../db/client';
import {
  auditLogs,
  eventCustomFields,
  eventSessions,
  eventSettings,
  events,
} from '../../db/schema';
import {
  ensureOrganizationActive,
  eventAuditValues,
  findAvailableEventCode,
  findAvailableEventSlug,
  getEventDetailForUser,
  type EventAccess,
} from './event.service';

export async function duplicateEvent(actor: AuthUser, access: EventAccess, request?: Request) {
  ensureOrganizationActive(access.organization.status);

  const source = access.event;
  const name = `${source.name} (Copy)`.slice(0, 120);
  const slug = await findAvailableEventSlug(name);
  const eventCode = await findAvailableEventCode(slug);

  const [sessionRows, fieldRows, settingsRows] = await Promise.all([
    db
      .select()
      .from(eventSessions)
      .where(eq(eventSessions.eventId, source.id))
      .orderBy(eventSessions.sortOrder, eventSessions.startsAt),
    db
      .select()
      .from(eventCustomFields)
      .where(eq(eventCustomFields.eventId, source.id))
      .orderBy(eventCustomFields.sortOrder),
    db
      .select({ settings: eventSettings.settings })
      .from(eventSettings)
      .where(eq(eventSettings.eventId, source.id))
      .limit(1),
  ]);

  const duplicated = await db.transaction(async (tx) => {
    const eventRows = await tx
      .insert(events)
      .values({
        organizationId: source.organizationId,
        categoryId: source.categoryId,
        name,
        slug,
        description: source.description,
        posterUrl: source.posterUrl,
        locationType: source.locationType,
        locationName: source.locationName,
        address: source.address,
        onlineUrl: source.onlineUrl,
        timezone: source.timezone,
        startsAt: source.startsAt,
        endsAt: source.endsAt,
        capacity: source.capacity,
        registrationType: source.registrationType,
        registrationApprovalMode: source.registrationApprovalMode,
        sessionRsvpEnabled: source.sessionRsvpEnabled,
        visibility: source.visibility,
        status: 'draft',
        registrationOpensAt: source.registrationOpensAt,
        registrationClosesAt: source.registrationClosesAt,
        eventCode,
        createdBy: actor.id,
      })
      .returning();
    const event = eventRows[0];

    if (!event) {
      throw new Error('Gagal menduplikasi event.');
    }

    const activeSessions = sessionRows.filter((session) => session.status !== 'archived');

    if (activeSessions.length > 0) {
      await tx.insert(eventSessions).values(
        activeSessions.map((session) => ({
          eventId: event.id,
          name: session.name,
          description: session.description,
          location: session.location,
          startsAt: session.startsAt,
          endsAt: session.endsAt,
          capacity: session.capacity,
          status: 'scheduled' as const,
          checkinOpensAt: session.checkinOpensAt,
          checkinClosesAt: session.checkinClosesAt,
          sortOrder: session.sortOrder,
          isRequired: session.isRequired,
        })),
      );
    }

    if (fieldRows.length > 0) {
      await tx.insert(eventCustomFields).values(
        fieldRows.map((field) => ({
          eventId: event.id,
          label: field.label,
          fieldKey: field.fieldKey,
          fieldType: field.fieldType,
          options: field.options,
          isRequired: field.isRequired,
          sortOrder: field.sortOrder,
          isActive: field.isActive,
        })),
      );
    }

    const sourceSettings = settingsRows[0]?.settings;
    if (sourceSettings && Object.keys(sourceSettings).length > 0) {
      await tx.insert(eventSettings).values({
        eventId: event.id,
        settings: sourceSettings,
      });
    }

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: source.organizationId,
        entityType: 'event',
        entityId: event.id,
        action: 'event.duplicate',
        afterData: {
          sourceEventId: source.id,
          name: event.name,
          slug: event.slug,
        },
        request,
      }),
    );

    return event;
  });

  return getEventDetailForUser(actor.id, duplicated.id);
}
