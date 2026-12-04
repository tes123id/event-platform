import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { eventCustomFields, events } from './events';
import { users } from './identity';
import { organizations } from './organizations';
import { citext } from './types';

export const registrationStatusEnum = pgEnum('registration_status', [
  'pending',
  'confirmed',
  'rejected',
  'cancelled',
  'waitlisted',
]);

export const registrationSourceEnum = pgEnum('registration_source', ['open', 'manual', 'import']);

export const importStatusEnum = pgEnum('import_status', [
  'uploaded',
  'validated',
  'committing',
  'committed',
  'failed',
]);

export const importRowStatusEnum = pgEnum('import_row_status', [
  'valid',
  'invalid',
  'duplicate',
  'imported',
  'skipped',
]);

export const participants = pgTable(
  'participants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    email: citext('email'),
    phone: text('phone'),
    institution: text('institution'),
    metadata: jsonb('metadata')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('participants_org_idx').on(table.organizationId),
    index('participants_org_email_idx').on(table.organizationId, sql`lower(${table.email})`),
    index('participants_org_name_idx').on(table.organizationId, table.name),
  ],
);

export const registrations = pgTable(
  'registrations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    participantId: uuid('participant_id')
      .notNull()
      .references(() => participants.id, { onDelete: 'restrict' }),
    registrationNumber: text('registration_number').notNull(),
    source: registrationSourceEnum('source').notNull().default('manual'),
    status: registrationStatusEnum('status').notNull().default('pending'),
    registeredAt: timestamp('registered_at', { withTimezone: true }).defaultNow().notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    confirmedBy: uuid('confirmed_by').references(() => users.id, { onDelete: 'set null' }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledBy: uuid('cancelled_by').references(() => users.id, { onDelete: 'set null' }),
    cancelReason: text('cancel_reason'),
    rejectionReason: text('rejection_reason'),
    consentAt: timestamp('consent_at', { withTimezone: true }),
    consentVersion: text('consent_version'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('registrations_number_unique').on(table.eventId, table.registrationNumber),
    index('registrations_event_status_idx').on(table.eventId, table.status, table.registeredAt),
    index('registrations_event_participant_idx').on(table.eventId, table.participantId),
  ],
);

export const registrationAnswers = pgTable(
  'registration_answers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    registrationId: uuid('registration_id')
      .notNull()
      .references(() => registrations.id, { onDelete: 'cascade' }),
    customFieldId: uuid('custom_field_id')
      .notNull()
      .references(() => eventCustomFields.id, { onDelete: 'cascade' }),
    value: jsonb('value').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('registration_answers_unique').on(table.registrationId, table.customFieldId),
  ],
);

export const participantQrTokens = pgTable(
  'participant_qr_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    registrationId: uuid('registration_id')
      .notNull()
      .references(() => registrations.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    tokenEncrypted: text('token_encrypted'),
    issuedAt: timestamp('issued_at', { withTimezone: true }).defaultNow().notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedBy: uuid('revoked_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('participant_qr_tokens_hash_unique').on(table.tokenHash),
    uniqueIndex('one_active_qr_per_registration')
      .on(table.registrationId)
      .where(sql`${table.revokedAt} IS NULL`),
    index('participant_qr_tokens_registration_idx').on(table.registrationId),
  ],
);

export const participantImports = pgTable(
  'participant_imports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    uploadedBy: uuid('uploaded_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    filename: text('filename').notNull(),
    mimeType: text('mime_type'),
    sizeBytes: integer('size_bytes'),
    status: importStatusEnum('status').notNull().default('uploaded'),
    totalRows: integer('total_rows').notNull().default(0),
    validRows: integer('valid_rows').notNull().default(0),
    invalidRows: integer('invalid_rows').notNull().default(0),
    duplicateRows: integer('duplicate_rows').notNull().default(0),
    createdRows: integer('created_rows').notNull().default(0),
    errorSummary: jsonb('error_summary')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    committedAt: timestamp('committed_at', { withTimezone: true }),
  },
  (table) => [index('participant_imports_event_idx').on(table.eventId, table.createdAt)],
);

export const participantImportRows = pgTable(
  'participant_import_rows',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    importId: uuid('import_id')
      .notNull()
      .references(() => participantImports.id, { onDelete: 'cascade' }),
    rowNumber: integer('row_number').notNull(),
    rawData: jsonb('raw_data')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    normalizedData: jsonb('normalized_data')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    errors: jsonb('errors')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    status: importRowStatusEnum('status').notNull().default('valid'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('participant_import_rows_unique').on(table.importId, table.rowNumber),
    index('participant_import_rows_status_idx').on(table.importId, table.status),
  ],
);
