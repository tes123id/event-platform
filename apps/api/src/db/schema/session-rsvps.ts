import { index, pgEnum, pgTable, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { eventSessions } from './events';
import { registrations } from './participants';

export const sessionRsvpStatusEnum = pgEnum('session_rsvp_status', ['reserved', 'cancelled']);

export const sessionRsvps = pgTable(
  'session_rsvps',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => eventSessions.id, { onDelete: 'cascade' }),
    registrationId: uuid('registration_id')
      .notNull()
      .references(() => registrations.id, { onDelete: 'cascade' }),
    status: sessionRsvpStatusEnum('status').notNull().default('reserved'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('session_rsvps_session_registration_unique').on(
      table.sessionId,
      table.registrationId,
    ),
    index('session_rsvps_registration_idx').on(table.registrationId),
    index('session_rsvps_session_status_idx').on(table.sessionId, table.status),
  ],
);
