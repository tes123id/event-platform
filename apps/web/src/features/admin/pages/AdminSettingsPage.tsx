import type { NotificationSessionList, PlatformSettings } from '@event-platform/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ImageIcon,
  LoaderCircle,
  Mail,
  MessageCircle,
  Save,
  Settings2,
  Trash2,
  Upload,
} from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { Input } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { StickyFormActions } from '../../../components/ui/StickyFormActions';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';

const timezones = ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura', 'Asia/Singapore', 'UTC'];
const MAX_BRANDING_FILE_SIZE = 200 * 1024;
const BRANDING_FILE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'image/x-icon',
  'image/vnd.microsoft.icon',
];

export function AdminSettingsPage() {
  const query = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: async () => {
      const response = await apiFetch<{ settings: PlatformSettings }>('/admin/settings');
      return response.data.settings;
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin Platform"
        title="System settings"
        description="Konfigurasi dasar platform. Perubahan dicatat di audit log."
        actions={<Badge variant="brand">Admin only</Badge>}
      />

      {query.isPending ? (
        <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          Memuat pengaturan...
        </Card>
      ) : query.isError || !query.data ? (
        <Card className="p-6">
          <p className="text-sm text-rose-700">Gagal memuat pengaturan platform.</p>
          <Button variant="secondary" className="mt-3" onClick={() => void query.refetch()}>
            Coba lagi
          </Button>
        </Card>
      ) : (
        <SettingsForm settings={query.data} />
      )}
    </div>
  );
}

function SettingsForm({ settings }: { settings: PlatformSettings }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [platformName, setPlatformName] = useState(settings.platformName);
  const [supportEmail, setSupportEmail] = useState(settings.supportEmail);
  const [timezone, setTimezone] = useState(settings.defaultEventTimezone);
  const [registrationEnabled, setRegistrationEnabled] = useState(settings.registrationEnabled);
  const [whatsappEnabled, setWhatsappEnabled] = useState(settings.whatsappEnabled);
  const [emailSessionId, setEmailSessionId] = useState(settings.emailSessionId);
  const [whatsappSessionId, setWhatsappSessionId] = useState(settings.whatsappSessionId);
  const [logoLightUrl, setLogoLightUrl] = useState(settings.logoLightUrl);
  const [logoDarkUrl, setLogoDarkUrl] = useState(settings.logoDarkUrl);
  const [faviconUrl, setFaviconUrl] = useState(settings.faviconUrl);
  const [error, setError] = useState<string | null>(null);

  const sessionsQuery = useQuery({
    queryKey: ['admin', 'notification-sessions'],
    queryFn: async (): Promise<NotificationSessionList> => {
      const response = await apiFetch<NotificationSessionList>('/admin/notification-sessions');
      return response.data;
    },
    retry: false,
  });

  const notificationSessions = sessionsQuery.data?.items ?? [];

  function sessionOptions(channel: 'EMAIL' | 'WHATSAPP', currentId: string) {
    const options = [
      { value: '', label: 'Otomatis — session CONNECTED pertama' },
      ...notificationSessions
        .filter((session) => session.channel === channel)
        .map((session) => ({
          value: session.id,
          label: session.name,
          description: `${session.status}${session.identifier ? ` · ${session.identifier}` : ''}`,
        })),
    ];

    if (currentId && !options.some((option) => option.value === currentId)) {
      options.push({
        value: currentId,
        label: 'Session tersimpan',
        description: 'Tidak ditemukan pada daftar session saat ini',
      });
    }

    return options;
  }

  const mutation = useMutation({
    mutationFn: async (input: PlatformSettings) => {
      const response = await apiFetch<{ settings: PlatformSettings }>('/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify(input),
      });
      return response.data.settings;
    },
    onSuccess: () => {
      toast.success('Pengaturan platform tersimpan.');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'settings'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
      void queryClient.invalidateQueries({ queryKey: ['branding'] });
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal menyimpan pengaturan.',
      );
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    mutation.mutate({
      platformName: platformName.trim(),
      supportEmail: supportEmail.trim(),
      defaultEventTimezone: timezone,
      registrationEnabled,
      whatsappEnabled,
      emailSessionId,
      whatsappSessionId,
      logoLightUrl,
      logoDarkUrl,
      faviconUrl,
    });
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <Card className="p-6">
        <div className="flex items-center gap-2">
          <Settings2 className="size-5 text-brand-600" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-900">Identitas platform</h2>
        </div>
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Nama platform"
            value={platformName}
            onChange={(event) => setPlatformName(event.target.value)}
            required
            minLength={2}
            maxLength={100}
          />
          <Input
            label="Email support"
            type="email"
            value={supportEmail}
            onChange={(event) => setSupportEmail(event.target.value)}
            required
          />
          <div>
            <p className="text-sm font-medium text-slate-700">Timezone default event</p>
            <SearchableSelect
              value={timezone}
              onChange={setTimezone}
              options={timezones.map((value) => ({ value, label: value }))}
              searchPlaceholder="Cari timezone..."
              ariaLabel="Timezone default event"
              className="mt-1.5"
            />
          </div>
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <input
              type="checkbox"
              checked={registrationEnabled}
              onChange={(event) => setRegistrationEnabled(event.target.checked)}
              className="mt-0.5 size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            />
            <span>
              <span className="block text-sm font-medium text-slate-900">
                Registrasi publik aktif
              </span>
              <span className="mt-0.5 block text-xs leading-5 text-slate-500">
                Flag operasional untuk menutup registrasi publik saat maintenance.
              </span>
            </span>
          </label>
        </div>
      </Card>

      <Card className="p-6">
        <div className="flex items-center gap-2">
          <MessageCircle className="size-5 text-emerald-600" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">Channel notifikasi</h2>
            <p className="mt-1 text-sm text-slate-500">
              Email dan WhatsApp dikirim melalui Notif System. Pilih session pengirim untuk
              masing-masing channel.
            </p>
          </div>
        </div>

        {sessionsQuery.data?.configured === false ? (
          <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Integrasi Notif System belum dikonfigurasi di server. Isi NOTIF_API_URL dan
            NOTIF_API_KEY terlebih dahulu.
          </p>
        ) : null}
        {sessionsQuery.isError ? (
          <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            Gagal memuat session Notif System.
          </p>
        ) : null}

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <div className="flex items-center gap-2">
              <Mail className="size-4 text-sky-600" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-700">Session email</p>
            </div>
            <SearchableSelect
              value={emailSessionId}
              onChange={setEmailSessionId}
              options={sessionOptions('EMAIL', emailSessionId)}
              searchPlaceholder="Cari session email..."
              ariaLabel="Session notifikasi email"
              className="mt-1.5"
            />
            <p className="mt-1.5 text-xs leading-5 text-slate-500">
              Kosongkan untuk memakai session EMAIL CONNECTED pertama.
            </p>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <MessageCircle className="size-4 text-emerald-600" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-700">Session WhatsApp</p>
            </div>
            <SearchableSelect
              value={whatsappSessionId}
              onChange={setWhatsappSessionId}
              options={sessionOptions('WHATSAPP', whatsappSessionId)}
              searchPlaceholder="Cari session WhatsApp..."
              ariaLabel="Session notifikasi WhatsApp"
              className="mt-1.5"
            />
            <p className="mt-1.5 text-xs leading-5 text-slate-500">
              Kosongkan untuk memakai session WHATSAPP CONNECTED pertama.
            </p>
          </div>
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:col-span-2">
            <input
              type="checkbox"
              checked={whatsappEnabled}
              onChange={(event) => setWhatsappEnabled(event.target.checked)}
              className="mt-0.5 size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            />
            <span className="flex items-start gap-2">
              <MessageCircle className="mt-0.5 size-4 text-emerald-600" aria-hidden="true" />
              <span>
                <span className="block text-sm font-medium text-slate-900">
                  Notifikasi WhatsApp aktif
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-slate-500">
                  Kirim notifikasi transaksional dan pengumuman WhatsApp melalui session yang
                  dipilih.
                </span>
              </span>
            </span>
          </label>
        </div>
      </Card>

      <Card className="p-6">
        <div className="flex items-center gap-2">
          <ImageIcon className="size-5 text-brand-600" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">Branding visual</h2>
            <p className="mt-1 text-sm text-slate-500">
              Logo dan favicon dapat memakai URL atau file gambar. Perubahan langsung dipakai di
              aplikasi setelah disimpan.
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-2">
          <BrandingAssetField
            label="Logo latar terang"
            hint="Tampil pada tema terang. PNG, JPG, WebP, SVG, atau GIF maksimal 200 KB."
            value={logoLightUrl}
            onChange={setLogoLightUrl}
            previewClassName="max-h-16 max-w-[220px]"
          />
          <BrandingAssetField
            label="Logo latar gelap"
            hint="Tampil pada tema gelap dan panel gelap. Maksimal 200 KB."
            value={logoDarkUrl}
            onChange={setLogoDarkUrl}
            previewClassName="max-h-16 max-w-[220px]"
            darkPreview
          />
          <div className="lg:col-span-2">
            <BrandingAssetField
              label="Favicon"
              hint="Ikon tab browser. Gunakan gambar persegi, misalnya PNG 64×64 atau ICO."
              value={faviconUrl}
              onChange={setFaviconUrl}
              previewClassName="size-12"
              faviconPreview
            />
          </div>
        </div>
      </Card>

      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </p>
      ) : null}

      <StickyFormActions>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="size-4" aria-hidden="true" />
          )}
          {mutation.isPending ? 'Menyimpan...' : 'Simpan pengaturan'}
        </Button>
      </StickyFormActions>
    </form>
  );
}

interface BrandingAssetFieldProps {
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
  previewClassName?: string;
  darkPreview?: boolean;
  faviconPreview?: boolean;
}

function BrandingAssetField({
  label,
  hint,
  value,
  onChange,
  previewClassName,
  darkPreview = false,
  faviconPreview = false,
}: BrandingAssetFieldProps) {
  const inputId = useId();
  const [fileError, setFileError] = useState<string | null>(null);
  const isDataUrl = value.startsWith('data:');

  async function readFile(file: File): Promise<void> {
    setFileError(null);

    if (!BRANDING_FILE_TYPES.includes(file.type) && !file.name.toLowerCase().endsWith('.ico')) {
      setFileError('Format file harus PNG, JPG, WebP, GIF, SVG, atau ICO.');
      return;
    }

    if (file.size > MAX_BRANDING_FILE_SIZE) {
      setFileError('Ukuran file maksimal 200 KB.');
      return;
    }

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(reader.error ?? new Error('Gagal membaca file.'));
        reader.readAsDataURL(file);
      });

      if (!dataUrl.startsWith('data:image/')) {
        setFileError('File tersebut bukan gambar yang didukung.');
        return;
      }

      onChange(dataUrl);
    } catch {
      setFileError('Gagal membaca file. Coba file lain.');
    }
  }

  return (
    <div className="space-y-2">
      <Input
        label={label}
        value={isDataUrl ? '' : value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={isDataUrl ? 'File gambar terunggah' : 'https://contoh.com/logo.png'}
        hint={hint}
      />

      <div className="flex flex-wrap items-center gap-2">
        <label
          htmlFor={inputId}
          className={buttonClasses({
            variant: 'secondary',
            size: 'sm',
            className: 'cursor-pointer',
          })}
        >
          <Upload className="size-4" aria-hidden="true" />
          {isDataUrl ? 'Ganti file' : 'Unggah file'}
        </label>
        <input
          id={inputId}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon,.ico"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) {
              void readFile(file);
            }
          }}
        />
        {value ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange('')}>
            <Trash2 className="size-4" aria-hidden="true" />
            Hapus
          </Button>
        ) : null}
      </div>

      {value ? (
        <div
          className={`flex min-h-20 items-center justify-center rounded-xl border p-3 ${
            darkPreview ? 'border-slate-700 bg-slate-900' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <img
            src={value}
            alt={`Pratinjau ${label.toLowerCase()}`}
            className={`w-auto object-contain ${previewClassName ?? 'max-h-16 max-w-[220px]'} ${
              faviconPreview ? 'rounded-md' : ''
            }`}
          />
        </div>
      ) : (
        <div className="flex min-h-20 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 text-xs text-slate-400">
          Belum ada gambar
        </div>
      )}

      {fileError ? (
        <p className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
          {fileError}
        </p>
      ) : null}
    </div>
  );
}
