import type { PlatformSettings } from '@event-platform/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle, MessageCircle, Save, Settings2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { Input } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { apiFetch, ApiError } from '../../../lib/api';

const timezones = ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura', 'Asia/Singapore', 'UTC'];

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
        <SettingsForm key={JSON.stringify(query.data)} settings={query.data} />
      )}
    </div>
  );
}

function SettingsForm({ settings }: { settings: PlatformSettings }) {
  const queryClient = useQueryClient();
  const [platformName, setPlatformName] = useState(settings.platformName);
  const [supportEmail, setSupportEmail] = useState(settings.supportEmail);
  const [timezone, setTimezone] = useState(settings.defaultEventTimezone);
  const [registrationEnabled, setRegistrationEnabled] = useState(settings.registrationEnabled);
  const [whatsappEnabled, setWhatsappEnabled] = useState(settings.whatsappEnabled);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async (input: PlatformSettings) => {
      const response = await apiFetch<{ settings: PlatformSettings }>('/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify(input),
      });
      return response.data.settings;
    },
    onSuccess: () => {
      setNotice('Pengaturan platform tersimpan.');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'settings'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
    },
    onError: (mutationError) => {
      setNotice(null);
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal menyimpan pengaturan.',
      );
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    setError(null);
    mutation.mutate({
      platformName: platformName.trim(),
      supportEmail: supportEmail.trim(),
      defaultEventTimezone: timezone,
      registrationEnabled,
      whatsappEnabled,
    });
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <Card className="p-6">
        <div className="flex items-center gap-2">
          <Settings2 className="size-5 text-brand-600" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-900">Identitas platform</h2>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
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
                  Kirim notifikasi transaksional dan pengumuman WhatsApp jika integrasi Notif System
                  dikonfigurasi di server.
                </span>
              </span>
            </span>
          </label>
        </div>
      </Card>

      {notice ? (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </p>
      ) : null}

      <Button type="submit" disabled={mutation.isPending}>
        {mutation.isPending ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <Save className="size-4" aria-hidden="true" />
        )}
        {mutation.isPending ? 'Menyimpan...' : 'Simpan pengaturan'}
      </Button>
    </form>
  );
}
