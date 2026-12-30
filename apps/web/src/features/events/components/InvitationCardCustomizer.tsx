import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  EventDetail,
  InvitationCardPanelPosition,
  InvitationCardQrPosition,
  InvitationCardQrVerticalPosition,
  InvitationCardSettings,
} from '@event-platform/shared';
import { LoaderCircle, Palette, RotateCcw, Save } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { Input } from '../../../components/ui/Input';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';
import { eventLocationText } from '../event-utils';
import { renderInvitationCard } from '../invitation-card';
import { SAMPLE_QR_DATA_URL } from '../sample-qr';
import { ColorPickerField } from './ColorPickerField';

interface InvitationCardDraft {
  showText: boolean;
  accentColor: string;
  panelColor: string;
  textColor: string;
  heading: string;
  panelPosition: InvitationCardPanelPosition;
  panelCustomY: number;
  qrPosition: InvitationCardQrPosition;
  qrVerticalPosition: InvitationCardQrVerticalPosition;
  qrCustomY: number;
}

interface InvitationCardCustomizerProps {
  event: EventDetail;
  settings: InvitationCardSettings;
}

interface VerticalPositionControlProps {
  label: string;
  value: InvitationCardPanelPosition;
  customValue: number;
  customInputId: string;
  onChange: (value: InvitationCardPanelPosition) => void;
  onCustomChange: (value: number) => void;
}

const VERTICAL_POSITION_OPTIONS: Array<{ value: InvitationCardPanelPosition; label: string }> = [
  { value: 'top', label: 'Atas' },
  { value: 'center', label: 'Tengah' },
  { value: 'bottom', label: 'Bawah' },
  { value: 'custom', label: 'Custom' },
];

function draftFromSettings(settings: InvitationCardSettings): InvitationCardDraft {
  return {
    showText: settings.showText,
    accentColor: settings.accentColor,
    panelColor: settings.panelColor,
    textColor: settings.textColor,
    heading: settings.heading,
    panelPosition: settings.panelPosition,
    panelCustomY: settings.panelCustomY,
    qrPosition: settings.qrPosition,
    qrVerticalPosition: settings.qrVerticalPosition,
    qrCustomY: settings.qrCustomY,
  };
}

function sameDraft(left: InvitationCardDraft, right: InvitationCardDraft): boolean {
  return (
    left.showText === right.showText &&
    left.accentColor.toLowerCase() === right.accentColor.toLowerCase() &&
    left.panelColor.toLowerCase() === right.panelColor.toLowerCase() &&
    left.textColor.toLowerCase() === right.textColor.toLowerCase() &&
    left.heading.trim() === right.heading.trim() &&
    left.panelPosition === right.panelPosition &&
    left.panelCustomY === right.panelCustomY &&
    left.qrPosition === right.qrPosition &&
    left.qrVerticalPosition === right.qrVerticalPosition &&
    left.qrCustomY === right.qrCustomY
  );
}

function VerticalPositionControl({
  label,
  value,
  customValue,
  customInputId,
  onChange,
  onCustomChange,
}: VerticalPositionControlProps) {
  return (
    <div className="min-w-0">
      <span className="block text-sm font-medium text-slate-700">{label}</span>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {VERTICAL_POSITION_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
              value === option.value
                ? 'border-brand-300 bg-brand-50 text-brand-800'
                : 'border-slate-200 text-slate-600 hover:border-slate-300'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {value === 'custom' ? (
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor={customInputId} className="text-xs font-medium text-slate-600">
              Posisi vertikal kustom
            </label>
            <span className="text-xs font-semibold tabular-nums text-slate-700">
              {Math.round(customValue)}%
            </span>
          </div>
          <input
            id={customInputId}
            type="range"
            min={0}
            max={100}
            step={1}
            value={customValue}
            onChange={(event) => onCustomChange(Number(event.target.value))}
            className="mt-2 h-2 w-full accent-brand-600"
          />
          <p className="mt-1 text-xs text-slate-500">0% paling atas, 100% paling bawah.</p>
        </div>
      ) : null}
    </div>
  );
}

export function InvitationCardCustomizer({ event, settings }: InvitationCardCustomizerProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [draft, setDraft] = useState<InvitationCardDraft | null>(null);
  const [error, setError] = useState<string | null>(null);

  const saved = draftFromSettings(settings);
  const customization = draft ?? saved;
  const dirty = draft !== null && !sameDraft(customization, saved);
  const headingInvalid = customization.showText && customization.heading.trim().length === 0;

  const settingsMutation = useMutation({
    mutationFn: async (next: InvitationCardDraft) => {
      const response = await apiFetch<{ settings: InvitationCardSettings }>(
        `/events/${event.id}/invitation-cards/settings`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            ...next,
            heading: next.heading.trim() || saved.heading,
          }),
        },
      );
      return response.data.settings;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['event', event.id, 'invitation-card', 'settings'], updated);
      setDraft(null);
      setError(null);
      toast.success('Kustomisasi kartu undangan disimpan.');
      void queryClient.invalidateQueries({
        queryKey: ['event', event.id, 'invitation-card'],
      });
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : 'Gagal menyimpan kustomisasi kartu undangan.',
      );
    },
  });

  const templateUrl = settings.templateUrl;
  const previewQuery = useQuery({
    queryKey: [
      'event',
      event.id,
      'invitation-card',
      'preview',
      templateUrl,
      settings.orientation,
      customization,
    ],
    queryFn: async () => {
      if (!templateUrl) {
        throw new Error('Template kartu undangan belum diunggah.');
      }

      return renderInvitationCard({
        participantName: 'Nama Peserta',
        registrationNumber: 'REG-2026-0001',
        eventName: event.name,
        eventStartsAt: event.startsAt,
        timezone: event.timezone,
        location: eventLocationText(event),
        qrImageDataUrl: SAMPLE_QR_DATA_URL,
        templateUrl,
        orientation: settings.orientation,
        ...customization,
        heading: customization.heading.trim() || saved.heading,
      });
    },
    enabled: Boolean(templateUrl),
    retry: false,
  });

  function updateDraft<K extends keyof InvitationCardDraft>(key: K, value: InvitationCardDraft[K]) {
    setDraft({ ...customization, [key]: value });
  }

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <Palette className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">Kustomisasi tampilan kartu</h2>
            <p className="mt-1 text-sm text-slate-500">
              Atur warna panel, warna aksen, judul, tampilan teks, serta posisi panel dan QR.
              Perubahan berlaku untuk preview, unduhan satuan, dan unduhan massal.
            </p>
          </div>
        </div>
      </div>

      {error ? (
        <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </p>
      ) : null}

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="min-w-0 space-y-4">
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">Tampilkan teks di panel</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  Nonaktifkan untuk menyembunyikan teks dan hanya menampilkan QR Code dengan padding
                  yang proporsional.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={customization.showText}
                aria-label="Tampilkan teks di panel kartu undangan"
                onClick={() => updateDraft('showText', !customization.showText)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
                  customization.showText ? 'bg-brand-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${
                    customization.showText ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {customization.showText ? (
            <>
              <Input
                label="Judul kartu"
                value={customization.heading}
                maxLength={60}
                onChange={(changeEvent) => updateDraft('heading', changeEvent.target.value)}
                error={headingInvalid ? 'Judul kartu tidak boleh kosong.' : undefined}
                hint="Maksimal 60 karakter."
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <ColorPickerField
                  label="Warna aksen"
                  value={customization.accentColor}
                  onChange={(value) => updateDraft('accentColor', value)}
                />
                <ColorPickerField
                  label="Warna panel"
                  value={customization.panelColor}
                  onChange={(value) => updateDraft('panelColor', value)}
                />
                <ColorPickerField
                  label="Warna teks"
                  value={customization.textColor}
                  onChange={(value) => updateDraft('textColor', value)}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <VerticalPositionControl
                  label="Posisi panel data"
                  value={customization.panelPosition}
                  customValue={customization.panelCustomY}
                  customInputId="invitation-panel-custom-y"
                  onChange={(value) => updateDraft('panelPosition', value)}
                  onCustomChange={(value) => updateDraft('panelCustomY', value)}
                />

                <div className="min-w-0">
                  <span className="block text-sm font-medium text-slate-700">
                    Posisi QR di panel
                  </span>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {(
                      [
                        { value: 'left', label: 'Kiri' },
                        { value: 'right', label: 'Kanan' },
                      ] as Array<{ value: InvitationCardQrPosition; label: string }>
                    ).map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={customization.qrPosition === option.value}
                        onClick={() => updateDraft('qrPosition', option.value)}
                        className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                          customization.qrPosition === option.value
                            ? 'border-brand-300 bg-brand-50 text-brand-800'
                            : 'border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <p className="rounded-xl border border-brand-100 bg-brand-50/60 p-3 text-xs leading-5 text-slate-600">
                Teks panel disembunyikan. Kartu hanya menampilkan QR Code di tengah horizontal
                dengan padding yang proporsional.
              </p>
              <VerticalPositionControl
                label="Posisi QR Code"
                value={customization.qrVerticalPosition}
                customValue={customization.qrCustomY}
                customInputId="invitation-qr-custom-y"
                onChange={(value) => updateDraft('qrVerticalPosition', value)}
                onCustomChange={(value) => updateDraft('qrCustomY', value)}
              />
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() => setDraft(null)}
              disabled={!dirty || settingsMutation.isPending}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              Reset
            </Button>
            <Button
              className="w-full sm:w-auto"
              onClick={() => settingsMutation.mutate(customization)}
              disabled={!dirty || headingInvalid || settingsMutation.isPending}
            >
              {settingsMutation.isPending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="size-4" aria-hidden="true" />
              )}
              Simpan kustomisasi
            </Button>
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-700">Preview kartu</span>
            <span className="text-xs text-slate-400">Data contoh</span>
          </div>
          <div className="mt-2 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
            {!templateUrl ? (
              <div className="flex min-h-56 flex-col items-center justify-center p-6 text-center text-sm text-slate-500">
                Unggah template kartu untuk melihat preview kustomisasi.
              </div>
            ) : previewQuery.isPending ? (
              <div className="flex min-h-56 items-center justify-center gap-2 text-sm text-slate-500">
                <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
                Menyiapkan preview...
              </div>
            ) : previewQuery.isError ? (
              <div className="flex min-h-56 items-center justify-center p-6 text-center text-sm text-rose-700">
                {previewQuery.error instanceof Error
                  ? previewQuery.error.message
                  : 'Gagal membuat preview kartu undangan.'}
              </div>
            ) : (
              <img
                src={previewQuery.data}
                alt="Preview kustomisasi kartu undangan"
                className="mx-auto max-h-[28rem] w-full object-contain"
              />
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
