import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  TICKET_CARD_HEADER_HEIGHT,
  TICKET_CARD_HEIGHT,
  TICKET_CARD_WIDTH,
  type EventDetail,
  type TicketCardSettings,
} from '@event-platform/shared';
import {
  Download,
  ImagePlus,
  LoaderCircle,
  Palette,
  RefreshCw,
  Save,
  Trash2,
  Ticket,
  Upload,
} from 'lucide-react';
import { useRef, useState, type ChangeEvent, type RefObject } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, apiUpload, ApiError } from '../../../lib/api';
import { renderParticipantTicketCard } from '../ticket-card';
import { SAMPLE_QR_DATA_URL } from '../sample-qr';
import { BatchDownloadDialog } from './BatchDownloadDialog';
import { ColorPickerField } from './ColorPickerField';
import { ImageCropDialog, type ImageCropSpec } from './ImageCropDialog';

interface TicketCardManagerProps {
  event: EventDetail;
}

type TicketCardImageKind = 'background' | 'header';

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const TICKET_IMAGE_CROP_SPECS: Record<TicketCardImageKind, ImageCropSpec> = {
  background: {
    width: TICKET_CARD_WIDTH,
    height: TICKET_CARD_HEIGHT,
    title: 'Sesuaikan gambar latar',
    maxPreviewWidth: '17rem',
    filePrefix: 'tiket-background',
  },
  header: {
    width: TICKET_CARD_WIDTH,
    height: TICKET_CARD_HEADER_HEIGHT,
    title: 'Sesuaikan gambar header',
    maxPreviewWidth: '32rem',
    filePrefix: 'tiket-header',
  },
};
const ACCENT_PRESETS = ['#4f46e5', '#0f766e', '#be123c', '#b45309', '#1d4ed8', '#0f172a'];

function ticketLocation(event: EventDetail): string | null {
  const parts = [event.locationName, event.address].filter((value): value is string =>
    Boolean(value),
  );

  if (parts.length > 0) {
    return parts.join(', ');
  }

  return event.locationType === 'online' ? 'Online' : null;
}

interface TicketImageFieldProps {
  title: string;
  description: string;
  url: string | null;
  inputRef: RefObject<HTMLInputElement | null>;
  uploading: boolean;
  disabled: boolean;
  previewClassName: string;
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onDelete: () => void;
}

function TicketImageField({
  title,
  description,
  url,
  inputRef,
  uploading,
  disabled,
  previewClassName,
  onFileChange,
  onDelete,
}: TicketImageFieldProps) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900">{title}</p>
          <p className="mt-1 text-xs leading-5 text-slate-500">{description}</p>
        </div>
        <Badge variant={url ? 'success' : 'neutral'}>{url ? 'Aktif' : 'Default'}</Badge>
      </div>

      {url ? (
        <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
          <img
            src={url}
            alt={`Preview ${title.toLowerCase()}`}
            className={`mx-auto w-full object-contain ${previewClassName}`}
          />
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-2">
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          onChange={onFileChange}
        />
        <Button
          variant="secondary"
          size="sm"
          onClick={() => inputRef.current?.click()}
          disabled={disabled}
        >
          {uploading ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Upload className="size-4" aria-hidden="true" />
          )}
          {url ? 'Ganti gambar' : 'Unggah gambar'}
        </Button>
        {url ? (
          <Button
            variant="ghost"
            size="sm"
            className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
            onClick={onDelete}
            disabled={disabled}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            Hapus
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function TicketCardManager({ event }: TicketCardManagerProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const backgroundInputRef = useRef<HTMLInputElement>(null);
  const headerInputRef = useRef<HTMLInputElement>(null);
  const [accentDraft, setAccentDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TicketCardImageKind | null>(null);
  const [pendingImage, setPendingImage] = useState<{
    kind: TicketCardImageKind;
    file: File;
  } | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);

  const settingsQueryKey = ['event', event.id, 'ticket-card', 'settings'] as const;

  const settingsQuery = useQuery({
    queryKey: settingsQueryKey,
    queryFn: async (): Promise<TicketCardSettings> => {
      const response = await apiFetch<{ settings: TicketCardSettings }>(
        `/events/${event.id}/ticket-card/settings`,
      );
      return response.data.settings;
    },
  });

  const settings = settingsQuery.data;
  const accentColor = accentDraft ?? settings?.accentColor ?? '#4f46e5';
  const accentDirty = Boolean(
    settings && accentColor.toLowerCase() !== settings.accentColor.toLowerCase(),
  );

  function applySettings(updated: TicketCardSettings) {
    queryClient.setQueryData(settingsQueryKey, updated);
    void queryClient.invalidateQueries({
      queryKey: ['event', event.id, 'ticket-card'],
    });
  }

  const uploadMutation = useMutation({
    mutationFn: async ({ kind, file }: { kind: TicketCardImageKind; file: File }) => {
      const formData = new FormData();
      formData.append('file', file);
      const response = await apiUpload<{ settings: TicketCardSettings }>(
        `/events/${event.id}/ticket-card/${kind}`,
        formData,
      );
      return response.data.settings;
    },
    onSuccess: (updated, variables) => {
      applySettings(updated);
      setPendingImage(null);
      setError(null);
      toast.success(
        variables.kind === 'background'
          ? 'Gambar latar tiket berhasil diunggah.'
          : 'Gambar header tiket berhasil diunggah.',
      );
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : 'Gagal mengunggah gambar tiket.',
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (kind: TicketCardImageKind) => {
      const response = await apiFetch<{ settings: TicketCardSettings }>(
        `/events/${event.id}/ticket-card/${kind}`,
        { method: 'DELETE' },
      );
      return response.data.settings;
    },
    onSuccess: (updated) => {
      applySettings(updated);
      setDeleteTarget(null);
      setError(null);
      toast.success('Gambar tiket dihapus. Desain default akan digunakan.');
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal menghapus gambar tiket.',
      );
    },
  });

  const colorMutation = useMutation({
    mutationFn: async (value: string) => {
      const response = await apiFetch<{ settings: TicketCardSettings }>(
        `/events/${event.id}/ticket-card/settings`,
        {
          method: 'PATCH',
          body: JSON.stringify({ accentColor: value }),
        },
      );
      return response.data.settings;
    },
    onSuccess: (updated) => {
      applySettings(updated);
      setAccentDraft(null);
      setError(null);
      toast.success('Warna aksen tiket disimpan.');
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : 'Gagal menyimpan warna aksen tiket.',
      );
    },
  });

  const headerTextMutation = useMutation({
    mutationFn: async (showHeaderText: boolean) => {
      const response = await apiFetch<{ settings: TicketCardSettings }>(
        `/events/${event.id}/ticket-card/settings`,
        {
          method: 'PATCH',
          body: JSON.stringify({ showHeaderText }),
        },
      );
      return response.data.settings;
    },
    onSuccess: (updated) => {
      applySettings(updated);
      setError(null);
      toast.success(
        updated.showHeaderText
          ? 'Teks informasi di header ditampilkan.'
          : 'Teks informasi di header disembunyikan.',
      );
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : 'Gagal menyimpan opsi teks header tiket.',
      );
    },
  });

  const previewQuery = useQuery({
    queryKey: ['event', event.id, 'ticket-card', 'preview', settings],
    queryFn: async () => {
      if (!settings) {
        throw new Error('Pengaturan tiket belum dimuat.');
      }

      return renderParticipantTicketCard({
        eventName: event.name,
        eventStartsAt: event.startsAt,
        timezone: event.timezone,
        location: ticketLocation(event),
        participantName: 'Nama Peserta',
        registrationNumber: 'REG-2026-0001',
        qrImageDataUrl: SAMPLE_QR_DATA_URL,
        backgroundImageUrl: settings.backgroundImageUrl,
        headerImageUrl: settings.headerImageUrl,
        accentColor: settings.accentColor,
        showHeaderText: settings.showHeaderText,
      });
    },
    enabled: Boolean(settings),
    retry: false,
  });

  function handleFileChange(kind: TicketCardImageKind, input: ChangeEvent<HTMLInputElement>) {
    const file = input.target.files?.[0];
    input.target.value = '';

    if (!file) {
      return;
    }

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Gambar harus berupa PNG, JPG, atau WebP.');
      return;
    }

    if (file.size > MAX_IMAGE_SIZE) {
      setError('Ukuran gambar maksimal 5 MB.');
      return;
    }

    setError(null);
    setPendingImage({ kind, file });
  }

  function closeCropDialog() {
    if (uploadMutation.isPending) {
      return;
    }

    setPendingImage(null);
    setError(null);
  }

  const imageMutationBusy = uploadMutation.isPending || deleteMutation.isPending;
  const deletingLabel = deleteTarget === 'background' ? 'gambar latar' : 'gambar header';

  return (
    <div className="space-y-5">
      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </p>
      ) : null}

      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Ticket className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900">
                Personalisasi tiket peserta
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Tambahkan gambar latar dan header sendiri, serta atur warna aksen tiket. Gaya ini
                otomatis dipakai pada unduhan tiket satuan, halaman tiket publik, dan unduhan
                massal.
              </p>
            </div>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setBatchOpen(true)}
            disabled={!settings}
          >
            <Download className="size-4" aria-hidden="true" />
            Unduh semua tiket
          </Button>
        </div>

        {settingsQuery.isPending ? (
          <div className="mt-5 flex items-center gap-2 text-sm text-slate-500">
            <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
            Memuat pengaturan tiket...
          </div>
        ) : settingsQuery.isError || !settings ? (
          <div className="mt-5">
            <p className="text-sm text-rose-700">Gagal memuat pengaturan tiket.</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => void settingsQuery.refetch()}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              Coba lagi
            </Button>
          </div>
        ) : (
          <div className="mt-5 grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
            <div className="min-w-0 space-y-4">
              <TicketImageField
                title="Gambar latar"
                description="Dipakai sebagai latar penuh tiket di belakang panel data peserta. Cocok dengan rasio portrait 1080 × 1600."
                url={settings.backgroundImageUrl}
                inputRef={backgroundInputRef}
                uploading={
                  uploadMutation.isPending && uploadMutation.variables?.kind === 'background'
                }
                disabled={imageMutationBusy}
                previewClassName="max-h-44"
                onFileChange={(changeEvent) => handleFileChange('background', changeEvent)}
                onDelete={() => setDeleteTarget('background')}
              />

              <TicketImageField
                title="Gambar header"
                description="Dipakai sebagai banner di bagian atas tiket. Cocok dengan rasio lebar 1080 × 420."
                url={settings.headerImageUrl}
                inputRef={headerInputRef}
                uploading={uploadMutation.isPending && uploadMutation.variables?.kind === 'header'}
                disabled={imageMutationBusy}
                previewClassName="max-h-32"
                onFileChange={(changeEvent) => handleFileChange('header', changeEvent)}
                onDelete={() => setDeleteTarget('header')}
              />

              {settings.headerImageUrl ? (
                <div className="min-w-0 rounded-xl border border-slate-200 p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">Teks informasi header</p>
                      <p className="mt-1 text-xs leading-5 text-slate-500">
                        Tampilkan nama event, tanggal, dan lokasi di atas gambar header. Nonaktifkan
                        untuk memakai gambar header sepenuhnya tanpa teks maupun lapisan gelap.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={settings.showHeaderText}
                      aria-label="Tampilkan teks informasi di header"
                      disabled={headerTextMutation.isPending}
                      onClick={() => headerTextMutation.mutate(!settings.showHeaderText)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-50 ${
                        settings.showHeaderText ? 'bg-brand-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${
                          settings.showHeaderText ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    {settings.showHeaderText
                      ? 'Teks informasi sedang ditampilkan di header.'
                      : 'Header sepenuhnya menggunakan gambar tanpa teks informasi.'}
                  </p>
                </div>
              ) : null}

              <div className="min-w-0 rounded-xl border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">Warna aksen</p>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      Digunakan untuk label tiket dan bingkai QR.
                    </p>
                  </div>
                  <Palette className="size-4 shrink-0 text-brand-600" aria-hidden="true" />
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                  <ColorPickerField
                    label="Warna aksen tiket"
                    value={accentColor}
                    onChange={setAccentDraft}
                    disabled={colorMutation.isPending}
                  />
                  <Button
                    className="w-full sm:w-auto"
                    onClick={() => colorMutation.mutate(accentColor)}
                    disabled={!accentDirty || colorMutation.isPending}
                  >
                    {colorMutation.isPending ? (
                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Save className="size-4" aria-hidden="true" />
                    )}
                    Simpan warna
                  </Button>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500">Preset:</span>
                  {ACCENT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAccentDraft(preset)}
                      aria-label={`Pilih warna ${preset}`}
                      className={`size-7 rounded-full border-2 transition ${
                        accentColor.toLowerCase() === preset
                          ? 'border-slate-900 ring-2 ring-slate-200'
                          : 'border-white shadow ring-1 ring-slate-200'
                      }`}
                      style={{ backgroundColor: preset }}
                    />
                  ))}
                </div>
              </div>

              <p className="text-xs leading-5 text-slate-500">
                Format PNG, JPG, atau WebP. Maksimal 5 MB per gambar. Setelah memilih gambar, Anda
                dapat menyesuaikan posisi dan zoom sebelum menyimpan. Jika gambar tidak diunggah,
                tiket memakai desain default.
              </p>
            </div>

            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-slate-700">Preview tiket</span>
                <span className="text-xs text-slate-400">Data contoh</span>
              </div>
              <div className="mt-2 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                {previewQuery.isPending ? (
                  <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-slate-500">
                    <LoaderCircle
                      className="size-4 animate-spin text-brand-600"
                      aria-hidden="true"
                    />
                    Menyiapkan preview...
                  </div>
                ) : previewQuery.isError ? (
                  <div className="flex min-h-64 items-center justify-center p-6 text-center text-sm text-rose-700">
                    {previewQuery.error instanceof Error
                      ? previewQuery.error.message
                      : 'Gagal membuat preview tiket.'}
                  </div>
                ) : (
                  <img
                    src={previewQuery.data}
                    alt="Preview personalisasi tiket peserta"
                    className="mx-auto max-h-[34rem] w-full object-contain"
                  />
                )}
              </div>
              {!settings.backgroundImageUrl && !settings.headerImageUrl ? (
                <p className="mt-2 flex items-start gap-1.5 text-xs leading-5 text-slate-500">
                  <ImagePlus className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  Unggah gambar latar atau header untuk mengganti latar dan banner default.
                </p>
              ) : null}
            </div>
          </div>
        )}
      </Card>

      {batchOpen ? (
        <BatchDownloadDialog
          event={event}
          initialType="ticket"
          onClose={() => setBatchOpen(false)}
        />
      ) : null}

      {pendingImage ? (
        <ImageCropDialog
          key={`${pendingImage.kind}-${pendingImage.file.name}-${pendingImage.file.size}-${pendingImage.file.lastModified}`}
          spec={TICKET_IMAGE_CROP_SPECS[pendingImage.kind]}
          file={pendingImage.file}
          busy={uploadMutation.isPending}
          error={error}
          onCancel={closeCropDialog}
          onConfirm={(croppedFile) => {
            setError(null);
            uploadMutation.mutate({ kind: pendingImage.kind, file: croppedFile });
          }}
        />
      ) : null}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={`Hapus ${deletingLabel} tiket?`}
        description={`${deletingLabel === 'gambar latar' ? 'Gambar latar' : 'Gambar header'} akan dihapus dan tiket kembali memakai desain default untuk bagian tersebut.`}
        confirmLabel="Hapus gambar"
        variant="danger"
        busy={deleteMutation.isPending}
        error={deleteMutation.error instanceof ApiError ? deleteMutation.error.message : null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            deleteMutation.mutate(deleteTarget);
          }
        }}
      />
    </div>
  );
}
