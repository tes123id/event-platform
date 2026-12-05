import type { AnnouncementChannel } from '@event-platform/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './identity';
import { organizations, roles } from './organizations';
import { citext } from './types';

export const eventStatusEnum = pgEnum('event_status', [
  'draft',
  'published',
  'ongoing',
  'completed',
  'cancelled',
  'archived',
]);

export const eventVisibilityEnum = pgEnum('event_visibility', ['public', 'unlisted', 'private']);

export const eventLocationTypeEnum = pgEnum('event_location_type', [
  'physical',
  'online',
  'hybrid',
]);

export const registrationTypeEnum = pgEnum('registration_type', ['open', 'closed']);

export const registrationApprovalModeEnum = pgEnum('registration_approval_mode', [
  'auto_confirm',
  'manual_approval',
]);

export const sessionStatusEnum = pgEnum('session_status', [
  'scheduled',
  'completed',
  'cancelled',
  'archived',
]);

export const customFieldTypeEnum = pgEnum('custom_field_type', [
  'text',
  'email',
  'phone',
  'textarea',
  'select',
  'radio',
  'checkbox',
]);

export const eventCategories = pgTable(
  'event_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('event_categories_slug_unique').on(table.slug)],
);

export const events = pgTable(
  'events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').references(() => eventCategories.id, {
      onDelete: 'set null',
    }),
    name: text('name').notNull(),
    slug: citext('slug').notNull(),
    description: text('description'),
    posterUrl: text('poster_url'),
    locationType: eventLocationTypeEnum('location_type').notNull().default('physical'),
    locationName: text('location_name'),
    address: text('address'),
    onlineUrl: text('online_url'),
    timezone: text('timezone').notNull().default('Asia/Jakarta'),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    capacity: integer('capacity'),
    registrationType: registrationTypeEnum('registration_type').notNull().default('closed'),
    registrationApprovalMode: registrationApprovalModeEnum('registration_approval_mode')
      .notNull()
      .default('auto_confirm'),
    visibility: eventVisibilityEnum('visibility').notNull().default('unlisted'),
    status: eventStatusEnum('status').notNull().default('draft'),
    registrationOpensAt: timestamp('registration_opens_at', { withTimezone: true }),
    registrationClosesAt: timestamp('registration_closes_at', { withTimezone: true }),
    registrationSeq: integer('registration_seq').notNull().default(0),
    sessionRsvpEnabled: boolean('session_rsvp_enabled').notNull().default(false),
    eventCode: text('event_code'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelReason: text('cancel_reason'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('events_slug_unique').on(table.slug),
    uniqueIndex('events_event_code_unique').on(table.eventCode),
    index('events_org_status_idx').on(table.organizationId, table.status, table.startsAt),
    index('events_public_catalog_idx').on(table.visibility, table.status, table.startsAt),
    check('events_time_valid', sql`${table.endsAt} > ${table.startsAt}`),
    check('events_capacity_valid', sql`${table.capacity} IS NULL OR ${table.capacity} > 0`),
  ],
);

export const eventSessions = pgTable(
  'event_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    location: text('location'),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    capacity: integer('capacity'),
    status: sessionStatusEnum('status').notNull().default('scheduled'),
    checkinOpensAt: timestamp('checkin_opens_at', { withTimezone: true }),
    checkinClosesAt: timestamp('checkin_closes_at', { withTimezone: true }),
    sortOrder: integer('sort_order').notNull().default(0),
    isRequired: boolean('is_required').notNull().default(false),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('event_sessions_event_idx').on(table.eventId, table.sortOrder, table.startsAt),
    check('event_sessions_time_valid', sql`${table.endsAt} > ${table.startsAt}`),
    check(
      'event_sessions_checkin_window_valid',
      sql`${table.checkinClosesAt} IS NULL OR ${table.checkinOpensAt} IS NULL OR ${table.checkinClosesAt} > ${table.checkinOpensAt}`,
    ),
    check('event_sessions_capacity_valid', sql`${table.capacity} IS NULL OR ${table.capacity} > 0`),
  ],
);

export const eventStaff = pgTable(
  'event_staff',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleKey: text('role_key')
      .notNull()
      .references(() => roles.key, { onDelete: 'restrict' }),
    allSessions: boolean('all_sessions').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('event_staff_event_user_unique').on(table.eventId, table.userId),
    index('event_staff_user_idx').on(table.userId),
  ],
);

export const eventStaffSessions = pgTable(
  'event_staff_sessions',
  {
    eventStaffId: uuid('event_staff_id')
      .notNull()
      .references(() => eventStaff.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => eventSessions.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.eventStaffId, table.sessionId] })],
);

export const eventCustomFields = pgTable(
  'event_custom_fields',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    fieldKey: text('field_key').notNull(),
    fieldType: customFieldTypeEnum('field_type').notNull(),
    options: jsonb('options')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    isRequired: boolean('is_required').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('event_custom_fields_key_unique').on(table.eventId, table.fieldKey),
    index('event_custom_fields_event_idx').on(table.eventId, table.sortOrder),
  ],
);

export const eventSettings = pgTable('event_settings', {
  eventId: uuid('event_id')
    .primaryKey()
    .references(() => events.id, { onDelete: 'cascade' }),
  settings: jsonb('settings')
    .$type<Record<string, unknown>>()
    .notNull()
    .default(sql`'{}'::jsonb`),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const announcementAudienceEnum = pgEnum('announcement_audience', [
  'confirmed',
  'pending',
  'checked_in',
]);

export const eventAnnouncements = pgTable(
  'event_announcements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    sessionId: uuid('session_id').references(() => eventSessions.id, { onDelete: 'set null' }),
    subject: text('subject').notNull(),
    message: text('message').notNull(),
    audience: announcementAudienceEnum('audience').notNull(),
    channels: jsonb('channels')
      .$type<AnnouncementChannel[]>()
      .notNull()
      .default(sql`'["email"]'::jsonb`),
    recipientCount: integer('recipient_count').notNull().default(0),
    sentCount: integer('sent_count').notNull().default(0),
    failedCount: integer('failed_count').notNull().default(0),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('event_announcements_event_idx').on(table.eventId, table.createdAt)],
);
