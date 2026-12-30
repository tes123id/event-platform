import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { events } from '../../db/schema';
import { deleteUploadedImage } from '../../lib/image-upload';

export const EVENT_POSTER_DIRECTORY = 'event-posters';

export async function cleanupUnusedEventPoster(url: string | null | undefined): Promise<void> {
  if (!url || !url.startsWith(`/uploads/${EVENT_POSTER_DIRECTORY}/`)) {
    return;
  }

  const rows = await db
    .select({ id: events.id })
    .from(events)
    .where(eq(events.posterUrl, url))
    .limit(1);

  if (rows.length === 0) {
    await deleteUploadedImage(url, EVENT_POSTER_DIRECTORY);
  }
}
