import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  EventDetail,
  InvitationCardData,
  InvitationCardOrientation,
  InvitationCardRecipient,
  InvitationCardSettings,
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
import { apiFetch, apiUpload, ApiError } from '../../../lib/api';

interface InvitationCardManagerProps {
  event: EventDetail;
}

const MAX_TEMPLATE_SIZE = 5 * 1024 * 1024;

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Gagal memuat gambar.'));
    image.src = source;
  });
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

function wrapText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;

    if (context.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }

    if (current) {
      lines.push(current);
    }

    if (lines.length === maxLines) {
      break;
    }

    current = word;
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  if (lines.length === maxLines) {
    const consumed = lines.join(' ');
    if (consumed.length < text.length) {
      let last = lines[maxLines - 1] ?? '';
      while (last.length > 0 && context.measureText(`${last}…`).width > maxWidth) {
        last = last.slice(0, -1);
      }
      lines[maxLines - 1] = `${last}…`;
    }
  }

  return lines;
}

async function renderCard(data: InvitationCardData): Promise<string> {
  const [template, qr] = await Promise.all([
    loadImage(data.templateUrl),
    loadImage(data.qrImageDataUrl),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = template.naturalWidth || template.width;
  canvas.height = template.naturalHeight || template.height;
  const context = canvas.getContext('2d');

  if (!context || canvas.width === 0 || canvas.height === 0) {
    throw new Error('Gagal menyiapkan kanvas kartu.');
  }

  if (canvas.width > 8000 || canvas.height > 8000 || canvas.width * canvas.height > 40_000_000) {
    throw new Error('Dimensi template terlalu besar. Gunakan gambar maksimal 8000 piksel.');
  }

  const width = canvas.width;
  const height = canvas.height;
  const margin = Math.round(width * 0.035);
  const panelHeight = Math.round(height * (data.orientation === 'portrait' ? 0.32 : 0.4));
  const panelX = margin;
  const panelY = height - panelHeight - margin;
  const panelWidth = width - margin * 2;
  const inner = Math.round(panelHeight * 0.09);
  const qrBoxSize = Math.round(Math.min(panelHeight - inner * 2, width * 0.17));
  const qrBoxX = panelX + panelWidth - inner - qrBoxSize;
  const qrBoxY = panelY + (panelHeight - qrBoxSize) / 2;
  const textX = panelX + inner;
  const textWidth = qrBoxX - inner - textX;
  const baseSize = Math.max(12, Math.round(width / 42));

  context.drawImage(template, 0, 0, width, height);

  roundedRect(context, panelX, panelY, panelWidth, panelHeight, Math.round(baseSize * 0.8));
  context.fillStyle = 'rgba(255, 255, 255, 0.94)';
  context.fill();
  context.strokeStyle = 'rgba(15, 23, 42, 0.10)';
  context.lineWidth = Math.max(1, Math.round(width * 0.0015));
  context.stroke();

  context.fillStyle = '#4f46e5';
  context.font = `700 ${Math.round(baseSize * 0.62)}px Arial, sans-serif`;
  context.fillText('KARTU UNDANGAN', textX, panelY + inner + baseSize * 0.55);

  let textY = panelY + inner + baseSize * 2.05;
  context.fillStyle = '#0f172a';
  context.font = `700 ${Math.round(baseSize * 1.2)}px Arial, sans-serif`;

  const nameLines = wrapText(context, data.participantName, textWidth, 2);
  for (const line of nameLines) {
    context.fillText(line, textX, textY);
    textY += Math.round(baseSize * 1.28);
  }

  context.fillStyle = '#334155';
  context.font = `600 ${Math.round(baseSize * 0.78)}px Arial, sans-serif`;
  const eventLines = wrapText(context, data.eventName, textWidth, 2);
  for (const line of eventLines) {
    context.fillText(line, textX, textY);
    textY += Math.round(baseSize * 0.95);
  }

  const dateText = new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: data.timezone,
  }).format(new Date(data.eventStartsAt));
  const metaLines = [dateText, data.location, `No. registrasi: ${data.registrationNumber}`].filter(
    Boolean,
  );

  context.fillStyle = '#475569';
  context.font = `400 ${Math.round(baseSize * 0.68)}px Arial, sans-serif`;

  for (const line of metaLines) {
    const wrapped = wrapText(context, line, textWidth, 2);
    for (const part of wrapped) {
      if (textY > panelY + panelHeight - inner * 0.4) {
        break;
      }
      context.fillText(part, textX, textY);
      textY += Math.round(baseSize * 0.86);
    }
  }

  context.fillStyle = '#ffffff';
  roundedRect(context, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, Math.round(baseSize * 0.6));
  context.fill();
  context.strokeStyle = 'rgba(15, 23, 42, 0.12)';
  context.stroke();

  const qrInset = Math.round(qrBoxSize * 0.09);
  context.drawImage(
    qr,
    qrBoxX + qrInset,
    qrBoxY + qrInset,
    qrBoxSize - qrInset * 2,
    qrBoxSize - qrInset * 2,
  );

  return canvas.toDataURL('image/png');
}

function formatDate(value: string, timezone: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: timezone,
  }).format(new Date(value));
}

export function InvitationCardManager({ event }: InvitationCardManagerProps) {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [orientationDraft, setOrientationDraft] = useState<InvitationCardOrientation | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [preview, setPreview] = useState<{ dataUrl: string; registrationNumber: string } | null>(
    null,
  );
  const [generatingId, setGeneratingId] = useState<string | null>(null);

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
      setNotice('Template kartu undangan berhasil diunggah.');
      setError(null);
      void queryClient.invalidateQueries({
        queryKey: ['event', event.id, 'invitation-card'],
      });
    },
    onError: (mutationError) => {
      setNotice(null);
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
      setNotice('Orientasi kartu undangan disimpan.');
      setError(null);
      void queryClient.invalidateQueries({
        queryKey: ['event', event.id, 'invitation-card'],
      });
    },
    onError: (mutationError) => {
      setNotice(null);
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
      setNotice('Template kartu undangan dihapus.');
      setError(null);
      void queryClient.invalidateQueries({
        queryKey: ['event', event.id, 'invitation-card'],
      });
    },
    onError: (mutationError) => {
      setNotice(null);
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

    setNotice(null);
    setError(null);
    uploadMutation.mutate(file);
  }

  async function generateCard(recipient: InvitationCardRecipient) {
    setGeneratingId(recipient.registrationId);
    setError(null);

    try {
      const response = await apiFetch<{ card: InvitationCardData }>(
        `/events/${event.id}/invitation-cards/${recipient.registrationId}`,
      );
      const dataUrl = await renderCard(response.data.card);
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
      {notice ? (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </p>
      ) : null}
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
                dan lokasi akan ditempatkan otomatis pada area bawah kartu.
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
                      {value === 'portrait' ? 'Contoh 1080 × 1350' : 'Contoh 1350 × 1080'}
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
                Format PNG, JPG, atau WebP. Maksimal 5 MB. Gunakan area bawah kartu yang cukup lega
                untuk panel data peserta.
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

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Kartu peserta</h2>
            <p className="mt-1 text-sm text-slate-500">
              Buat dan unduh kartu undangan untuk peserta confirmed yang sudah memiliki QR.
            </p>
          </div>
          <Badge variant="neutral">{recipients.length} peserta</Badge>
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
