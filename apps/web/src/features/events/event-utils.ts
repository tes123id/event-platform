import type { EventStatus, EventVisibility, OrganizationRoleKey } from '@event-platform/shared';
import type { BadgeVariant } from '../../components/ui/Badge';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

export const eventStatusVariant: Record<EventStatus, BadgeVariant> = {
  draft: 'neutral',
  published: 'brand',
  ongoing: 'success',
  completed: 'info',
  cancelled: 'danger',
  archived: 'neutral',
};

export const eventStatusLabel: Record<EventStatus, string> = {
  draft: 'Draft',
  published: 'Published',
  ongoing: 'Ongoing',
  completed: 'Completed',
  cancelled: 'Cancelled',
  archived: 'Archived',
};

export const eventVisibilityLabel: Record<EventVisibility, string> = {
  public: 'Public',
  unlisted: 'Unlisted',
  private: 'Private',
};

export const eventLocationLabel = {
  physical: 'Lokasi fisik',
  online: 'Online',
  hybrid: 'Hybrid',
} as const;

export const eventRoleLabel: Record<OrganizationRoleKey, string> = {
  org_owner: 'Owner',
  org_manager: 'Manager',
  event_staff: 'Event Staff',
  checkin_operator: 'Check-in Operator',
};

export function formatEventDateTime(value: string, timezone: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timezone,
    timeZoneName: 'short',
  }).format(new Date(value));
}

export function formatEventDate(value: string, timezone: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: timezone,
  }).format(new Date(value));
}

export function formatEventTime(value: string, timezone: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timezone,
    timeZoneName: 'short',
  }).format(new Date(value));
}

export function toDateTimeLocal(value: string, timezone: string): string {
  return formatInTimeZone(new Date(value), timezone, "yyyy-MM-dd'T'HH:mm");
}

export function fromDateTimeLocal(value: string, timezone: string): string {
  return fromZonedTime(value, timezone).toISOString();
}

export function defaultDateTimeLocal(daysAhead: number, time: string, timezone: string): string {
  const date = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const day = formatInTimeZone(date, timezone, 'yyyy-MM-dd');
  return `${day}T${time}`;
}

export function eventLocationText(event: {
  locationType: 'physical' | 'online' | 'hybrid';
  locationName: string | null;
  address: string | null;
  onlineUrl: string | null;
}): string {
  if (event.locationType === 'online') {
    return event.onlineUrl || 'Online';
  }
  if (event.locationType === 'hybrid') {
    return event.locationName || event.onlineUrl || 'Hybrid';
  }
  return [event.locationName, event.address].filter(Boolean).join(', ') || 'Lokasi belum diisi';
}

export function registrationStatusVariant(state: string): BadgeVariant {
  if (state === 'open') return 'success';
  if (state === 'full' || state === 'cancelled') return 'danger';
  if (state === 'not_open') return 'warning';
  return 'neutral';
}
