import type {
  EventCustomField,
  EventSession,
  EventStaffMember,
  EventSummary,
  EventStaffRoleKey,
} from '@event-platform/shared';
import type { eventCustomFields, eventSessions, eventStaff, events } from '../../db/schema';

type EventRow = typeof events.$inferSelect;
type SessionRow = typeof eventSessions.$inferSelect;
type StaffRow = typeof eventStaff.$inferSelect;
type CustomFieldRow = typeof eventCustomFields.$inferSelect;

export function toEventSummary(
  event: EventRow,
  categoryName: string | null,
  sessionCount?: number,
): EventSummary {
  return {
    id: event.id,
    organizationId: event.organizationId,
    categoryId: event.categoryId,
    categoryName,
    name: event.name,
    slug: event.slug,
    description: event.description,
    posterUrl: event.posterUrl,
    locationType: event.locationType,
    locationName: event.locationName,
    address: event.address,
    onlineUrl: event.onlineUrl,
    timezone: event.timezone,
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt.toISOString(),
    capacity: event.capacity,
    registrationType: event.registrationType,
    registrationApprovalMode: event.registrationApprovalMode,
    sessionRsvpEnabled: event.sessionRsvpEnabled,
    visibility: event.visibility,
    status: event.status,
    registrationOpensAt: event.registrationOpensAt?.toISOString() ?? null,
    registrationClosesAt: event.registrationClosesAt?.toISOString() ?? null,
    publishedAt: event.publishedAt?.toISOString() ?? null,
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
    sessionCount,
  };
}

export function toEventSession(session: SessionRow, rsvpCount = 0): EventSession {
  return {
    id: session.id,
    eventId: session.eventId,
    name: session.name,
    description: session.description,
    location: session.location,
    startsAt: session.startsAt.toISOString(),
    endsAt: session.endsAt.toISOString(),
    capacity: session.capacity,
    rsvpCount,
    status: session.status,
    checkinOpensAt: session.checkinOpensAt?.toISOString() ?? null,
    checkinClosesAt: session.checkinClosesAt?.toISOString() ?? null,
    sortOrder: session.sortOrder,
    isRequired: session.isRequired,
    createdAt: session.createdAt.toISOString(),
    updatedAt: session.updatedAt.toISOString(),
  };
}

export function toEventStaff(
  staff: StaffRow,
  user: { name: string; email: string },
  sessionIds: string[],
): EventStaffMember {
  return {
    id: staff.id,
    eventId: staff.eventId,
    userId: staff.userId,
    name: user.name,
    email: user.email,
    roleKey: staff.roleKey as EventStaffRoleKey,
    allSessions: staff.allSessions,
    sessionIds,
    createdAt: staff.createdAt.toISOString(),
  };
}

export function toEventCustomField(field: CustomFieldRow): EventCustomField {
  return {
    id: field.id,
    eventId: field.eventId,
    label: field.label,
    fieldKey: field.fieldKey,
    fieldType: field.fieldType,
    options: field.options,
    isRequired: field.isRequired,
    sortOrder: field.sortOrder,
    isActive: field.isActive,
    createdAt: field.createdAt.toISOString(),
    updatedAt: field.updatedAt.toISOString(),
  };
}
