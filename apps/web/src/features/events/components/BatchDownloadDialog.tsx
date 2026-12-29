import { useQuery } from '@tanstack/react-query';
import type { BatchDownloadJob, EventDetail, InvitationCardSettings } from '@event-platform/shared';
import { PERMISSION_KEYS } from '@event-platform/shared';
import { Download, IdCard, LoaderCircle, QrCode, Ticket, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../../components/ui/Button';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';
import { cn } from '../../../lib/cn';
import {
  batchDownloadFileUrl,
  cancelBatchDownloadJob,
  createBatchDownloadJob,
  fetchBatchDownloadJob,
  type BatchAssetType,
  type BatchProgress,
} from '../batch-export';

interface BatchDownloadDialogProps {
  event: EventDetail;
  initialType?: BatchAssetType;
  onClose: () => void;
}

const POLL_INTERVAL_MS = 800;

function pickInitialType(
  initialType: BatchAssetType,
  canTicketQr: boolean,
  canCard: boolean,
): BatchAssetType {
  if (initialType === 'qr' && canTicketQr) {
    return 'qr';
  }
  if (initialType === 'ticket' && canTicketQr) {
    return 'ticket';
  }
  if (initialType === 'invitation-card' && canCard) {
    return 'invitation-card';
  }
  return canTicketQr ? 'ticket' : 'invitation-card';
}

function abortError(): DOMException {
  return new DOMException('Dibatalkan', 'AbortError');
}

function waitForPoll(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }

    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', handleAbort);
      resolve();
    }, POLL_INTERVAL_MS);

    function handleAbort() {
      window.clearTimeout(timer);
      reject(abortError());
    }

    signal.addEventListener('abort', handleAbort, { once: true });
  });
}

function triggerBrowserDownload(url: string, filename: string | null): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename ?? '';
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function BatchDownloadDialog({
  event,
  initialType = 'ticket',
  onClose,
}: BatchDownloadDialogProps) {
  const toast = useToast();
  const abortRef = useRef<AbortController | null>(null);
  const jobIdRef = useRef<string | null>(null);
  const canDownloadTicketQr = event.permissions.includes(PERMISSION_KEYS.REGISTRATION_MANAGE);
  const canDownloadCard = event.permissions.includes(PERMISSION_KEYS.INVITATION_CARD_MANAGE);
  const [type, setType] = useState<BatchAssetType>(() =>
    pickInitialType(initialType, canDownloadTicketQr, canDownloadCard),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<BatchProgress | null>(null);

  const settingsQuery = useQuery({
    queryKey: ['event', event.id, 'invitation-card', 'settings'],
    queryFn: async (): Promise<InvitationCardSettings> => {
      const response = await apiFetch<{ settings: InvitationCardSettings }>(
        `/events/${event.id}/invitation-cards/settings`,
      );
      return response.data.settings;
    },
    enabled: canDownloadCard,
  });

  const cardReady = Boolean(settingsQuery.data?.templateUrl);
  let cardNote: string | undefined;

  if (!canDownloadCard) {
    cardNote = 'Anda tidak memiliki izin mengelola kartu undangan.';
  } else if (settingsQuery.isPending) {
    cardNote = 'Memuat pengaturan template...';
  } else if (settingsQuery.isError) {
    cardNote = 'Gagal memuat pengaturan template kartu undangan.';
  } else if (!cardReady) {
    cardNote = 'Template belum diunggah. Unggah di tab Kartu undangan terlebih dahulu.';
  }

  const options: Array<{
    value: BatchAssetType;
    title: string;
    description: string;
    icon: typeof Ticket;
    disabled: boolean;
    note?: string;
  }> = [
    {
      value: 'ticket',
      title: 'Tiket peserta',
      description:
        'Kartu tiket PNG berisi QR, nama peserta, nomor registrasi, dan info event dengan personalisasi gambar serta warna yang Anda atur. Cocok untuk check-in.',
      icon: Ticket,
      disabled: !canDownloadTicketQr,
      note: canDownloadTicketQr ? undefined : 'Anda tidak memiliki izin mengelola tiket dan QR.',
    },
    {
      value: 'qr',
      title: 'QR saja',
      description: 'Gambar QR PNG saja yang mengarah ke halaman tiket publik peserta.',
      icon: QrCode,
      disabled: !canDownloadTicketQr,
      note: canDownloadTicketQr ? undefined : 'Anda tidak memiliki izin mengelola tiket dan QR.',
    },
    {
      value: 'invitation-card',
      title: 'Kartu undangan',
      description:
        'Kartu PNG dari template undangan yang diunggah, dengan data peserta, QR, dan kustomisasi tampilan pilihan Anda.',
      icon: IdCard,
      disabled: Boolean(cardNote),
      note: cardNote,
    },
  ];

  const selectedDisabled = Boolean(options.find((option) => option.value === type)?.disabled);
  const percentage =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.done / progress.total) * 100))
      : 0;

  let progressLabel = 'Memproses...';

  if (progress) {
    if (progress.status === 'pending' || progress.total === 0) {
      progressLabel = 'Menyiapkan data peserta...';
    } else if (progress.status === 'completed' || progress.done >= progress.total) {
      progressLabel = 'Menyiapkan file unduhan...';
    } else if (progress.current) {
      progressLabel = `Memproses ${progress.current}...`;
    }
  }

  useEffect(() => {
    function handleKeyDown(keyboardEvent: KeyboardEvent) {
      if (keyboardEvent.key === 'Escape' && !busy) {
        onClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [busy, onClose]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      const jobId = jobIdRef.current;

      if (jobId) {
        jobIdRef.current = null;
        void cancelBatchDownloadJob(event.id, jobId).catch(() => undefined);
      }
    },
    [event.id],
  );

  async function handleCancel() {
    const jobId = jobIdRef.current;
    jobIdRef.current = null;
    abortRef.current?.abort();

    if (jobId) {
      try {
        await cancelBatchDownloadJob(event.id, jobId);
      } catch {
        // Job might already be completed or gone; refreshing the dialog is enough.
      }
    }

    setProgress(null);
    setError(null);
    setBusy(false);
  }

  async function handleDownload() {
    setBusy(true);
    setError(null);
    setProgress({ done: 0, total: 0, status: 'pending' });
    const controller = new AbortController();
    abortRef.current = controller;
    jobIdRef.current = null;

    try {
      let job: BatchDownloadJob = await createBatchDownloadJob(event.id, type, controller.signal);
      jobIdRef.current = job.id;
      setProgress({
        done: job.processedCount,
        total: job.totalCount,
        status: job.status,
      });

      while (job.status === 'pending' || job.status === 'processing') {
        await waitForPoll(controller.signal);
        job = await fetchBatchDownloadJob(event.id, job.id, controller.signal);
        setProgress({
          done: job.processedCount,
          total: job.totalCount,
          status: job.status,
        });
      }

      if (job.status === 'failed') {
        throw new Error(job.errorMessage ?? 'Unduhan gagal dibuat.');
      }

      if (job.status === 'cancelled') {
        setProgress(null);
        return;
      }

      const completedJob = job;
      jobIdRef.current = null;
      triggerBrowserDownload(
        batchDownloadFileUrl(event.id, completedJob.id),
        completedJob.filename,
      );

      const succeeded = completedJob.processedCount - completedJob.failedCount;

      if (completedJob.failedCount > 0) {
        toast.info(
          `${succeeded} dari ${completedJob.totalCount} file berhasil dibuat. ${completedJob.failedCount} peserta dilewati dan dicatat di gagal.txt dalam ZIP.`,
          'Unduhan selesai sebagian',
        );
      } else {
        toast.success(
          `${succeeded} file berhasil diunduh dalam ${completedJob.filename ?? 'ZIP'}.`,
          'Unduhan batch selesai',
        );
      }

      onClose();
    } catch (downloadError) {
      if (downloadError instanceof DOMException && downloadError.name === 'AbortError') {
        setProgress(null);
        return;
      }

      setError(
        downloadError instanceof ApiError
          ? downloadError.message
          : downloadError instanceof Error
            ? downloadError.message
            : 'Gagal membuat file unduhan.',
      );
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-download-title"
      onMouseDown={(mouseEvent) => {
        if (mouseEvent.target === mouseEvent.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Download className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="batch-download-title" className="text-lg font-semibold text-slate-900">
                Unduh massal
              </h2>
              <p className="mt-1 text-sm leading-6 text-slate-500">
                Pilih format yang ingin diunduh. Semua peserta confirmed dengan QR aktif diproses di
                server dan dikemas ke dalam satu file ZIP.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
            aria-label="Tutup unduhan massal"
          >
            <X className="size-4" />
          </button>
        </div>

        <div role="radiogroup" aria-label="Format unduhan massal" className="mt-4 grid gap-2">
          {options.map((option) => {
            const Icon = option.icon;
            const active = type === option.value;

            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={option.disabled || busy}
                onClick={() => {
                  setType(option.value);
                  setError(null);
                }}
                className={cn(
                  'flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors',
                  active
                    ? 'border-brand-300 bg-brand-50'
                    : 'border-slate-200 hover:border-slate-300',
                  (option.disabled || busy) && 'cursor-not-allowed opacity-60',
                )}
              >
                <span
                  className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-lg',
                    active ? 'bg-brand-100 text-brand-700' : 'bg-slate-100 text-slate-500',
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    {option.title}
                  </span>
                  <span className="mt-0.5 block text-xs leading-5 text-slate-500">
                    {option.description}
                  </span>
                  {option.note ? (
                    <span className="mt-1 block text-xs leading-5 text-amber-700">
                      {option.note}
                    </span>
                  ) : null}
                </span>
                <span
                  className={cn(
                    'mt-1 flex size-4 shrink-0 items-center justify-center rounded-full border',
                    active ? 'border-brand-600' : 'border-slate-300',
                  )}
                >
                  {active ? <span className="size-2 rounded-full bg-brand-600" /> : null}
                </span>
              </button>
            );
          })}
        </div>

        <p className="mt-3 text-xs leading-5 text-slate-500">
          Peserta pending, rejected, cancelled, atau yang QR-nya belum aktif tidak disertakan.
        </p>

        {progress ? (
          <div className="mt-4 rounded-xl border border-brand-100 bg-brand-50/50 p-3">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-brand-800">
              <span className="min-w-0 truncate">{progressLabel}</span>
              {progress.total > 0 ? (
                <span className="shrink-0">
                  {progress.done} / {progress.total}
                </span>
              ) : null}
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white">
              <div
                className="h-full rounded-full bg-brand-600 transition-all"
                style={{ width: `${percentage}%` }}
              />
            </div>
          </div>
        ) : null}

        {error ? (
          <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        ) : null}

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {busy ? (
            <Button
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() => void handleCancel()}
            >
              Batalkan
            </Button>
          ) : (
            <Button variant="secondary" className="w-full sm:w-auto" onClick={onClose}>
              Tutup
            </Button>
          )}
          <Button
            className="w-full sm:w-auto"
            onClick={() => void handleDownload()}
            disabled={busy || selectedDisabled}
          >
            {busy ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="size-4" aria-hidden="true" />
            )}
            {busy ? 'Memproses...' : 'Unduh ZIP'}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
