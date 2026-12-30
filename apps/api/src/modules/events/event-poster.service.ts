import type { AuthUser, EventDetail } from '@event-platform/shared';
import { eq } from 'drizzle-orm';
import type { Request } from 'express';
import { db } from '../../db/client';
import { auditLogs, events } from '../../db/schema';
import { NotFoundError } from '../../lib/app-error';
import { deleteUploadedImage, storeUploadedImage } from '../../lib/image-upload';
import {
  ensureEventWritable,
  eventAuditValues,
  getEventDetailForUser,
  type EventAccess,
} from './event.service';
import { cleanupUnusedEventPoster, EVENT_POSTER_DIRECTORY } from './event-poster-storage';

async function getCurrentEventPoster(eventId: string) {
  const rows = await db
    .select({
      id: events.id,
      organizationId: events.organizationId,
      posterUrl: events.posterUrl,
    })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);

  const event = rows[0];

  if (!event) {
    throw new NotFoundError('Event tidak ditemukan.');
  }

  return event;
}

export async function uploadEventPoster(
  actor: AuthUser,
  access: EventAccess,
  file: Express.Multer.File,
  request?: Request,
): Promise<EventDetail> {
  ensureEventWritable(access);
  const current = await getCurrentEventPoster(access.event.id);

  const posterUrl = await storeUploadedImage({
    directory: EVENT_POSTER_DIRECTORY,
    filenamePrefix: current.id,
    file,
    invalidTypeMessage: 'Poster harus berupa gambar PNG, JPG, atau WebP yang valid.',
  });

  try {
    await db.transaction(async (tx) => {
      const rows = await tx
        .update(events)
        .set({ posterUrl, updatedAt: new Date() })
        .where(eq(events.id, current.id))
        .returning({ posterUrl: events.posterUrl });

      const updated = rows[0];

      if (!updated) {
        throw new NotFoundError('Event tidak ditemukan.');
      }

      await tx.insert(auditLogs).values(
        eventAuditValues({
          actorId: actor.id,
          organizationId: current.organizationId,
          entityType: 'event',
          entityId: current.id,
          action: 'event.poster.upload',
          beforeData: { posterUrl: current.posterUrl },
          afterData: { posterUrl: updated.posterUrl },
          request,
        }),
      );
    });
  } catch (error) {
    await deleteUploadedImage(posterUrl, EVENT_POSTER_DIRECTORY);
    throw error;
  }

  await cleanupUnusedEventPoster(current.posterUrl);
  return getEventDetailForUser(actor.id, current.id);
}

export async function deleteEventPoster(
  actor: AuthUser,
  access: EventAccess,
  request?: Request,
): Promise<EventDetail> {
  ensureEventWritable(access);
  const current = await getCurrentEventPoster(access.event.id);

  if (!current.posterUrl) {
    return getEventDetailForUser(actor.id, current.id);
  }

  await db.transaction(async (tx) => {
    await tx
      .update(events)
      .set({ posterUrl: null, updatedAt: new Date() })
      .where(eq(events.id, current.id));

    await tx.insert(auditLogs).values(
      eventAuditValues({
        actorId: actor.id,
        organizationId: current.organizationId,
        entityType: 'event',
        entityId: current.id,
        action: 'event.poster.delete',
        beforeData: { posterUrl: current.posterUrl },
        afterData: { posterUrl: null },
        request,
      }),
    );
  });

  await cleanupUnusedEventPoster(current.posterUrl);
  return getEventDetailForUser(actor.id, current.id);
}
