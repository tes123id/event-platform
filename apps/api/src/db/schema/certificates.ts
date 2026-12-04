import { index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { events } from './events';
import { users } from './identity';
import { registrations } from './participants';

export const eventCertificates = pgTable(
  'event_certificates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    registrationId: uuid('registration_id')
      .notNull()
      .references(() => registrations.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    participantName: text('participant_name').notNull(),
    eventName: text('event_name').notNull(),
    eventStartsAt: timestamp('event_starts_at', { withTimezone: true }).notNull(),
    eventTimezone: text('event_timezone').notNull(),
    organizationName: text('organization_name').notNull(),
    title: text('title').notNull(),
    signatoryName: text('signatory_name').notNull(),
    signatoryRole: text('signatory_role').notNull(),
    issuedBy: uuid('issued_by').references(() => users.id, { onDelete: 'set null' }),
    issuedAt: timestamp('issued_at', { withTimezone: true }).defaultNow().notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedBy: uuid('revoked_by').references(() => users.id, { onDelete: 'set null' }),
    revocationReason: text('revocation_reason'),
  },
  (table) => [
    uniqueIndex('event_certificates_code_unique').on(table.code),
    uniqueIndex('event_certificates_registration_unique').on(table.registrationId),
    index('event_certificates_event_idx').on(table.eventId, table.issuedAt),
  ],
);
