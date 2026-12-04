import { and, eq, gt, inArray, lte, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { auditLogs, events } from '../db/schema';
import { eventStatusAuditValues } from '../modules/events/event.service';
import { logger } from '../lib/logger';

const EVENT_STATUS_LOCK_KEY = 872_411_503;
const RUN_INTERVAL_MS = 5 * 60 * 1000;

export async function runEventStatusTransitions(): Promise<{
  ongoing: number;
  completed: number;
}> {
  return db.transaction(async (tx) => {
    const lockResult = await tx.execute<{ locked: boolean }>(
      sql`select pg_try_advisory_xact_lock(${EVENT_STATUS_LOCK_KEY}) as locked`,
    );
    const locked = lockResult.rows[0]?.locked;

    if (locked === false) {
      return { ongoing: 0, completed: 0 };
    }

    const now = new Date();

    const ongoingRows = await tx
      .update(events)
      .set({ status: 'ongoing', updatedAt: now })
      .where(and(eq(events.status, 'published'), lte(events.startsAt, now), gt(events.endsAt, now)))
      .returning({
        id: events.id,
        organizationId: events.organizationId,
        status: events.status,
      });

    const completedRows = await tx
      .update(events)
      .set({ status: 'completed', updatedAt: now })
      .where(and(inArray(events.status, ['published', 'ongoing']), lte(events.endsAt, now)))
      .returning({
        id: events.id,
        organizationId: events.organizationId,
        status: events.status,
      });

    const auditValues = [
      ...ongoingRows.map((event) => eventStatusAuditValues(event, 'event.status.ongoing')),
      ...completedRows.map((event) => eventStatusAuditValues(event, 'event.status.completed')),
    ];

    if (auditValues.length > 0) {
      await tx.insert(auditLogs).values(auditValues);
    }

    return {
      ongoing: ongoingRows.length,
      completed: completedRows.length,
    };
  });
}

export function startEventStatusJob() {
  const run = () => {
    void runEventStatusTransitions()
      .then((result) => {
        if (result.ongoing > 0 || result.completed > 0) {
          logger.info(result, 'Event status transition job completed');
        }
      })
      .catch((error) => {
        logger.error({ err: error }, 'Event status transition job failed');
      });
  };

  run();
  const timer = setInterval(run, RUN_INTERVAL_MS);
  timer.unref();
  return timer;
}
