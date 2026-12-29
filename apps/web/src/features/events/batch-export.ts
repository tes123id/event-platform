import type {
  EventDetail,
  InvitationCardData,
  ParticipantQrBatchItem,
  TicketCardData,
} from '@event-platform/shared';
import { apiFetch } from '../../lib/api';
import { renderInvitationCard } from './invitation-card';
import { renderParticipantTicketCard } from './ticket-card';
import { createZipBlob, dataUrlToBytes, type ZipFileEntry } from './zip';

export type BatchAssetType = 'ticket' | 'qr' | 'invitation-card';

export interface BatchProgress {
  done: number;
  total: number;
  current?: string;
}

export interface BatchSkippedItem {
  registrationNumber: string;
  participantName: string;
  reason: string;
}

export interface BatchExportResult {
  blob: Blob;
  filename: string;
  succeeded: number;
  total: number;
  skipped: BatchSkippedItem[];
}

interface BatchExportOptions {
  signal?: AbortSignal;
  onProgress?: (progress: BatchProgress) => void;
}

type EntryResult =
  | { ok: true; name: string; data: Uint8Array<ArrayBuffer> }
  | { ok: false; skipped: BatchSkippedItem };

function safeFileNamePart(value: string): string {
  const cleaned = value
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return cleaned || 'peserta';
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
  signal?: AbortSignal,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker() {
    for (;;) {
      if (signal?.aborted) {
        throw new DOMException('Dibatalkan', 'AbortError');
      }

      const currentIndex = nextIndex;
      nextIndex += 1;

      if (currentIndex >= items.length) {
        return;
      }

      const item = items[currentIndex];

      if (item === undefined) {
        continue;
      }

      results[currentIndex] = await worker(item, currentIndex);
    }
  }

  const workerCount = Math.min(limit, Math.max(1, items.length));
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

async function renderBatch<T>(
  event: EventDetail,
  prefix: string,
  items: T[],
  options: BatchExportOptions,
  emptyMessage: string,
  getDataUrl: (item: T) => Promise<string>,
  describe: (item: T) => { registrationNumber: string; participantName: string },
): Promise<BatchExportResult> {
  const total = items.length;

  if (total === 0) {
    throw new Error(emptyMessage);
  }

  options.onProgress?.({ done: 0, total });
  let done = 0;

  const results = await mapWithConcurrency(
    items,
    3,
    async (item): Promise<EntryResult> => {
      const info = describe(item);
      options.onProgress?.({ done, total, current: info.participantName });

      try {
        const dataUrl = await getDataUrl(item);
        return {
          ok: true,
          name: `${prefix}-${safeFileNamePart(info.registrationNumber)}.png`,
          data: dataUrlToBytes(dataUrl),
        };
      } catch (error) {
        return {
          ok: false,
          skipped: {
            ...info,
            reason: error instanceof Error ? error.message : 'Gagal membuat gambar.',
          },
        };
      } finally {
        done += 1;
        options.onProgress?.({ done, total, current: info.participantName });
      }
    },
    options.signal,
  );

  const files: ZipFileEntry[] = [];
  const skipped: BatchSkippedItem[] = [];
  let succeeded = 0;

  for (const result of results) {
    if (result.ok) {
      files.push({ name: result.name, data: result.data });
      succeeded += 1;
    } else {
      skipped.push(result.skipped);
    }
  }

  if (files.length === 0) {
    throw new Error('Tidak ada file yang berhasil dibuat. Pastikan QR peserta masih aktif.');
  }

  if (skipped.length > 0) {
    const encoder = new TextEncoder();
    const lines = [
      `${skipped.length} peserta dilewati saat membuat unduhan massal:`,
      '',
      ...skipped.map(
        (item) => `- ${item.participantName} (${item.registrationNumber}): ${item.reason}`,
      ),
    ];
    const encoded = encoder.encode(lines.join('\n'));
    const report = new Uint8Array(encoded.length);
    report.set(encoded);
    files.push({ name: 'gagal.txt', data: report });
  }

  return {
    blob: createZipBlob(files),
    filename: `${prefix}-${safeFileNamePart(event.slug || event.id)}.zip`,
    succeeded,
    total,
    skipped,
  };
}

async function fetchParticipantQrBatch(
  eventId: string,
  signal?: AbortSignal,
): Promise<ParticipantQrBatchItem[]> {
  const response = await apiFetch<{ items: ParticipantQrBatchItem[] }>(
    `/events/${eventId}/participants/qr-batch`,
    { signal },
  );

  return response.data.items;
}

async function fetchInvitationCardBatch(
  eventId: string,
  signal?: AbortSignal,
): Promise<InvitationCardData[]> {
  const response = await apiFetch<{ items: InvitationCardData[] }>(
    `/events/${eventId}/invitation-cards/batch`,
    { signal },
  );

  return response.data.items;
}

async function fetchTicketCardBatch(
  eventId: string,
  signal?: AbortSignal,
): Promise<TicketCardData[]> {
  const response = await apiFetch<{ items: TicketCardData[] }>(
    `/events/${eventId}/ticket-card/batch`,
    { signal },
  );

  return response.data.items;
}

export async function buildBatchExport(
  event: EventDetail,
  type: BatchAssetType,
  options: BatchExportOptions = {},
): Promise<BatchExportResult> {
  if (type === 'invitation-card') {
    const items = await fetchInvitationCardBatch(event.id, options.signal);

    return renderBatch(
      event,
      'kartu-undangan',
      items,
      options,
      'Belum ada peserta confirmed dengan QR aktif untuk dibuatkan kartu undangan.',
      (item) => renderInvitationCard(item),
      (item) => ({
        registrationNumber: item.registrationNumber,
        participantName: item.participantName,
      }),
    );
  }

  if (type === 'qr') {
    const items = await fetchParticipantQrBatch(event.id, options.signal);

    return renderBatch(
      event,
      'qr',
      items,
      options,
      'Belum ada peserta confirmed dengan QR aktif untuk diunduh.',
      async (item) => item.qrImageDataUrl,
      (item) => ({
        registrationNumber: item.registrationNumber,
        participantName: item.participantName,
      }),
    );
  }

  const items = await fetchTicketCardBatch(event.id, options.signal);

  return renderBatch(
    event,
    'tiket',
    items,
    options,
    'Belum ada peserta confirmed dengan QR aktif untuk dibuatkan tiket.',
    (item) => renderParticipantTicketCard(item),
    (item) => ({
      registrationNumber: item.registrationNumber,
      participantName: item.participantName,
    }),
  );
}
