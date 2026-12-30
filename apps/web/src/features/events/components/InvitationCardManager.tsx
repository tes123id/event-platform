import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  INVITATION_CARD_TEMPLATE_SIZES,
  type EventDetail,
  type InvitationCardData,
  type InvitationCardOrientation,
  type InvitationCardRecipient,
  type InvitationCardSettings,
} from '@event-platform/shared';
import {
  Download,
  IdCard,
  ImagePlus,
  LoaderCircle,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, apiUpload, ApiError } from '../../../lib/api';
import { renderInvitationCard } from '../invitation-card';
import { BatchDownloadDialog } from './BatchDownloadDialog';
import { ImageCropDialog, type ImageCropSpec } from './ImageCropDialog';
import { InvitationCardCustomizer } from './InvitationCardCustomizer';

interface InvitationCardManagerProps {
  event: EventDetail;
}

const MAX_TEMPLATE_SIZE = 5 * 1024 * 1024;

function formatDate(value: string, timezone: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: timezone,
  }).format(new Date(value));
}

export function InvitationCardManager({ event }: InvitationCardManagerProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [orientationDraft, setOrientationDraft] = useState<InvitationCardOrientation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pendingTemplate, setPendingTemplate] = useState<File | null>(null);
  const [preview, setPreview] = useState<{ dataUrl: string; registrationNumber: string } | null>(
    null,
  );
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);

  const settingsQuery = useQuery({
    queryKey: ['event', event.id, 'invitation-card', 'settings'],
    queryFn: async (): Promise<InvitationCardSettings> => {
      const response = await apiFetch<{ settings: InvitationCardSettings }>(
        `/events/${event.id}/invitation-cards/settings`,
      );
      return response.data.settings;
    },
  });

  const recipientsQuery = useQuery({
    queryKey: ['event', event.id, 'invitation-card', 'recipients'],
    queryFn: async (): Promise<InvitationCardRecipient[]> => {
      const response = await apiFetch<{ items: InvitationCardRecipient[] }>(
        `/events/${event.id}/invitation-cards`,
      );
      return response.data.items;
    },
  });

  const settings = settingsQuery.data;
  const orientation = orientationDraft ?? settings?.orientation ?? 'portrait';

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('orientation', orientation);
      const response = await apiUpload<{ settings: InvitationCardSettings }>(
        `/events/${event.id}/invitation-cards/template`,
        formData,
      );
      return response.data.settings;
    },
    onSuccess: (settings) => {
      setOrientationDraft(settings.orientation);
      setPendingTemplate(null);
      toast.success('Template kartu undangan berhasil diunggah.');
      setError(null);
      void queryClient.invalidateQueries({
        queryKey: ['event', event.id, 'invitation-card'],
      });
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : 'Gagal mengunggah template kartu undangan.',
      );
    },
  });

  const orientationMutation = useMutation({
    mutationFn: async (value: InvitationCardOrientation) => {
      const response = await apiFetch<{ settings: InvitationCardSettings }>(
        `/events/${event.id}/invitation-cards/settings`,
        {
          method: 'PATCH',
          body: JSON.stringify({ orientation: value }),
        },
      );
      return response.data.settings;
    },
    onSuccess: (settings) => {
      setOrientationDraft(settings.orientation);
      toast.success('Orientasi kartu undangan disimpan.');
      setError(null);
      void queryClient.invalidateQueries({
        queryKey: ['event', event.id, 'invitation-card'],
      });
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : 'Gagal menyimpan orientasi kartu.',
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await apiFetch(`/events/${event.id}/invitation-cards/template`, { method: 'DELETE' });
    },
    onSuccess: () => {
      setDeleteOpen(false);
      toast.success('Template kartu undangan dihapus.');
      setError(null);
      void queryClient.invalidateQueries({
        queryKey: ['event', event.id, 'invitation-card'],
      });
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : 'Gagal menghapus template kartu.',
      );
    },
  });

  const recipients = recipientsQuery.data ?? [];

  function handleFileChange(input: ChangeEvent<HTMLInputElement>) {
    const file = input.target.files?.[0];
    input.target.value = '';

    if (!file) {
      return;
    }

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Template harus berupa gambar PNG, JPG, atau WebP.');
      return;
    }

    if (file.size > MAX_TEMPLATE_SIZE) {
      setError('Ukuran template maksimal 5 MB.');
      return;
    }

    setError(null);
    setPendingTemplate(file);
  }

  function closeCropDialog() {
    if (uploadMutation.isPending) {
      return;
    }

    setPendingTemplate(null);
    setError(null);
  }

  const templateSize = INVITATION_CARD_TEMPLATE_SIZES[orientation];
  const templateCropSpec: ImageCropSpec = {
    width: templateSize.width,
    height: templateSize.height,
    title: 'Sesuaikan template kartu undangan',
    maxPreviewWidth: orientation === 'portrait' ? '16rem' : '28rem',
    filePrefix: `kartu-undangan-${orientation}`,
  };

  async function generateCard(recipient: InvitationCardRecipient) {
    setGeneratingId(recipient.registrationId);
    setError(null);

    try {
      const response = await apiFetch<{ card: InvitationCardData }>(
        `/events/${event.id}/invitation-cards/${recipient.registrationId}`,
      );
      const dataUrl = await renderInvitationCard(response.data.card);
      setPreview({ dataUrl, registrationNumber: recipient.registrationNumber });
    } catch (mutationError) {
      setPreview(null);
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : mutationError instanceof Error
            ? mutationError.message
            : 'Gagal membuat kartu undangan. Pastikan QR peserta sudah aktif.',
      );
    } finally {
      setGeneratingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </p>
      ) : null}

      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <IdCard className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Template kartu undangan</h2>
              <p className="mt-1 text-sm text-slate-500">
                Unggah desain kartu portrait atau landscape. QR, nama peserta, nama event, tanggal,
                dan lokasi akan ditempatkan otomatis pada panel yang posisinya dapat Anda atur.
              </p>
            </div>
          </div>
          <Badge variant={settings?.templateUrl ? 'success' : 'neutral'}>
            {settings?.templateUrl ? 'Template aktif' : 'Belum ada template'}
          </Badge>
        </div>

        {settingsQuery.isPending ? (
          <div className="mt-5 flex items-center gap-2 text-sm text-slate-500">
            <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
            Memuat template...
          </div>
        ) : settingsQuery.isError ? (
          <div className="mt-5">
            <p className="text-sm text-rose-700">Gagal memuat pengaturan kartu undangan.</p>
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
          <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_1.1fr]">
            <div>
              <span className="block text-sm font-medium text-slate-700">Orientasi</span>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {(['portrait', 'landscape'] as InvitationCardOrientation[]).map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setOrientationDraft(value);
                      orientationMutation.mutate(value);
                    }}
                    disabled={orientationMutation.isPending}
                    className={`rounded-xl border p-3 text-left text-sm transition-colors ${
                      orientation === value
                        ? 'border-brand-300 bg-brand-50 text-brand-800'
                        : 'border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <span className="block font-semibold">
                      {value === 'portrait' ? 'Portrait' : 'Landscape'}
                    </span>
                    <span className="mt-1 block text-xs opacity-75">
                      Rasio {INVITATION_CARD_TEMPLATE_SIZES[value].width} ×{' '}
                      {INVITATION_CARD_TEMPLATE_SIZES[value].height}
                    </span>
                  </button>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={handleFileChange}
                />
                <Button
                  variant="secondary"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadMutation.isPending}
                >
                  {uploadMutation.isPending ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="size-4" aria-hidden="true" />
                  )}
                  {settings?.templateUrl ? 'Ganti template' : 'Unggah template'}
                </Button>
                {settings?.templateUrl ? (
                  <Button
                    variant="ghost"
                    className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                    onClick={() => setDeleteOpen(true)}
                    disabled={deleteMutation.isPending}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    Hapus
                  </Button>
                ) : null}
              </div>

              <p className="mt-3 text-xs leading-5 text-slate-500">
                Format PNG, JPG, atau WebP. Maksimal 5 MB. Setelah memilih gambar, Anda dapat
                menyesuaikan posisi dan zoom sebelum menyimpan. Sisakan ruang yang cukup pada kartu
                untuk panel data peserta atau QR Code sesuai posisi yang dipilih.
              </p>
            </div>

            <div>
              {settings?.templateUrl ? (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                  <img
                    src={settings.templateUrl}
                    alt="Preview template kartu undangan"
                    className={`mx-auto w-full object-contain ${
                      orientation === 'portrait' ? 'max-h-80' : 'max-h-72'
                    }`}
                  />
                </div>
              ) : (
                <div className="flex min-h-56 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
                  <ImagePlus className="size-8 text-slate-300" aria-hidden="true" />
                  <p className="mt-2 text-sm font-medium text-slate-600">Belum ada template</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Unggah desain kartu untuk mulai membuat kartu undangan peserta.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </Card>

      {settings ? <InvitationCardCustomizer event={event} settings={settings} /> : null}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Kartu peserta</h2>
            <p className="mt-1 text-sm text-slate-500">
              Buat dan unduh kartu undangan untuk peserta confirmed yang sudah memiliki QR.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="neutral">{recipients.length} peserta</Badge>
            <Button
              variant="secondary"
              size="sm"
              disabled={
                !settings?.templateUrl || !recipients.some((recipient) => recipient.qrActive)
              }
              onClick={() => setBatchOpen(true)}
            >
              <Download className="size-4" aria-hidden="true" />
              Unduh semua
            </Button>
          </div>
        </div>

        {recipientsQuery.isPending ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
            <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
            Memuat peserta...
          </div>
        ) : recipientsQuery.isError ? (
          <div className="p-6">
            <p className="text-sm text-rose-700">Gagal memuat peserta.</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => void recipientsQuery.refetch()}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              Coba lagi
            </Button>
          </div>
        ) : recipients.length === 0 ? (
          <EmptyState
            icon={IdCard}
            title="Belum ada peserta confirmed"
            description="Kartu undangan dapat dibuat setelah peserta registrasi dan dikonfirmasi."
            className="m-4 border-0 bg-transparent"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-[0.12em] text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Peserta</th>
                  <th className="px-4 py-3 font-medium">No. registrasi</th>
                  <th className="px-4 py-3 font-medium">QR</th>
                  <th className="px-4 py-3 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recipients.map((recipient) => (
                  <tr key={recipient.registrationId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{recipient.participantName}</p>
                      <p className="text-xs text-slate-500">{recipient.participantEmail || '—'}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {recipient.registrationNumber}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={recipient.qrActive ? 'success' : 'warning'}>
                        {recipient.qrActive ? 'Aktif' : 'Belum terbit'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={
                          !settings?.templateUrl ||
                          !recipient.qrActive ||
                          generatingId === recipient.registrationId
                        }
                        onClick={() => void generateCard(recipient)}
                      >
                        {generatingId === recipient.registrationId ? (
                          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <IdCard className="size-4" aria-hidden="true" />
                        )}
                        Buat kartu
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {batchOpen ? (
        <BatchDownloadDialog
          event={event}
          initialType="invitation-card"
          onClose={() => setBatchOpen(false)}
        />
      ) : null}

      {pendingTemplate ? (
        <ImageCropDialog
          key={`${orientation}-${pendingTemplate.name}-${pendingTemplate.size}-${pendingTemplate.lastModified}`}
          spec={templateCropSpec}
          file={pendingTemplate}
          busy={uploadMutation.isPending}
          error={error}
          onCancel={closeCropDialog}
          onConfirm={(croppedFile) => {
            setError(null);
            uploadMutation.mutate(croppedFile);
          }}
        />
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        title="Hapus template kartu?"
        description="Template akan dihapus dan kartu undangan tidak dapat dibuat sampai template baru diunggah."
        confirmLabel="Hapus template"
        variant="danger"
        busy={deleteMutation.isPending}
        error={deleteMutation.error instanceof ApiError ? deleteMutation.error.message : null}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => deleteMutation.mutate()}
      />

      {preview ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Preview kartu undangan"
          onMouseDown={(mouseEvent) => {
            if (mouseEvent.target === mouseEvent.currentTarget) {
              setPreview(null);
            }
          }}
        >
          <div className="max-h-[92vh] w-full max-w-3xl overflow-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Preview kartu undangan</h2>
                <p className="mt-1 text-sm text-slate-500">
                  {formatDate(event.startsAt, event.timezone)}
                </p>
              </div>
              <button
                type="button"
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                onClick={() => setPreview(null)}
                aria-label="Tutup preview"
              >
                <X className="size-5" />
              </button>
            </div>
            <img
              src={preview.dataUrl}
              alt="Kartu undangan peserta"
              className="mt-4 w-full rounded-xl border border-slate-200 bg-slate-50 object-contain"
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPreview(null)}>
                Tutup
              </Button>
              <a
                href={preview.dataUrl}
                download={`kartu-undangan-${preview.registrationNumber}.png`}
                className={buttonClasses()}
              >
                <Download className="size-4" aria-hidden="true" />
                Unduh PNG
              </a>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
