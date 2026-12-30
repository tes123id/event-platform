import {
  mobileAppUpdateInputSchema,
  type MobileAppUpdateConfig,
  type MobileAppUpdateInput,
} from '@event-platform/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  ExternalLink,
  LoaderCircle,
  RefreshCw,
  Save,
  ShieldAlert,
  Smartphone,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { Input } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StickyFormActions } from '../../../components/ui/StickyFormActions';
import { Textarea } from '../../../components/ui/Textarea';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';

export function AdminMobileUpdatePage() {
  const query = useQuery({
    queryKey: ['admin', 'mobile-app-update'],
    queryFn: async (): Promise<MobileAppUpdateConfig> => {
      const response = await apiFetch<{ update: MobileAppUpdateConfig }>(
        '/admin/mobile-app-update',
      );
      return response.data.update;
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin Platform"
        title="Update Mobile App"
        description="Atur versi terbaru dan URL file aplikasi mobile Event 123. Perubahan langsung dipakai saat aplikasi memeriksa update."
        actions={<Badge variant="brand">Admin only</Badge>}
      />

      {query.isPending ? (
        <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          Memuat konfigurasi update...
        </Card>
      ) : query.isError || !query.data ? (
        <Card className="p-6">
          <p className="text-sm text-rose-700">Gagal memuat konfigurasi update aplikasi.</p>
          <Button variant="secondary" className="mt-3" onClick={() => void query.refetch()}>
            <RefreshCw className="size-4" aria-hidden="true" />
            Coba lagi
          </Button>
        </Card>
      ) : (
        <UpdateForm config={query.data} />
      )}
    </div>
  );
}

function UpdateForm({ config }: { config: MobileAppUpdateConfig }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [latestVersion, setLatestVersion] = useState(config.latestVersion);
  const [latestBuildNumber, setLatestBuildNumber] = useState(
    config.latestBuildNumber === null ? '' : String(config.latestBuildNumber),
  );
  const [downloadUrl, setDownloadUrl] = useState(config.downloadUrl);
  const [required, setRequired] = useState(config.required);
  const [releaseNotes, setReleaseNotes] = useState(config.releaseNotes);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async (input: MobileAppUpdateInput) => {
      const response = await apiFetch<{ update: MobileAppUpdateConfig }>(
        '/admin/mobile-app-update',
        {
          method: 'PATCH',
          body: JSON.stringify(input),
        },
      );
      return response.data.update;
    },
    onSuccess: (update) => {
      setLatestVersion(update.latestVersion);
      setLatestBuildNumber(
        update.latestBuildNumber === null ? '' : String(update.latestBuildNumber),
      );
      setDownloadUrl(update.downloadUrl);
      setRequired(update.required);
      setReleaseNotes(update.releaseNotes);
      setError(null);
      toast.success(
        update.enabled
          ? 'Konfigurasi update aplikasi tersimpan.'
          : 'Pengecekan update aplikasi dinonaktifkan.',
      );
      void queryClient.invalidateQueries({ queryKey: ['admin', 'mobile-app-update'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : 'Gagal menyimpan konfigurasi update aplikasi.',
      );
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsed = mobileAppUpdateInputSchema.safeParse({
      latestVersion,
      latestBuildNumber,
      downloadUrl,
      required,
      releaseNotes,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Data konfigurasi update tidak valid.');
      return;
    }

    mutation.mutate(parsed.data);
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Smartphone className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Status update mobile</h2>
              <p className="mt-1 text-sm text-slate-500">
                Aplikasi mobile memeriksa update saat pertama dijalankan dan lewat menu titik tiga →{' '}
                <strong>Cek Update</strong>.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant={config.enabled ? 'success' : 'neutral'}>
              {config.enabled ? 'Aktif' : 'Nonaktif'}
            </Badge>
            {config.enabled ? (
              <Badge variant={config.required ? 'danger' : 'info'}>
                {config.required ? 'Update wajib' : 'Update opsional'}
              </Badge>
            ) : null}
          </div>
        </div>

        <dl className="mt-5 grid gap-4 text-sm md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <dt className="text-xs text-slate-500">Versi terbaru</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {config.latestVersion || 'Belum diatur'}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <dt className="text-xs text-slate-500">Build number</dt>
            <dd className="mt-1 font-semibold text-slate-900">
              {config.latestBuildNumber === null ? 'Belum diatur' : config.latestBuildNumber}
            </dd>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 md:col-span-2">
            <dt className="text-xs text-slate-500">Link download publik</dt>
            <dd className="mt-1 break-all text-sm font-medium text-slate-900">
              <a
                href={config.downloadPageUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-brand-600 hover:text-brand-700"
              >
                {config.downloadPageUrl}
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
            </dd>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 md:col-span-2">
            <dt className="text-xs text-slate-500">URL file APK / toko aplikasi</dt>
            <dd className="mt-1 break-all text-sm font-medium text-slate-900">
              {config.downloadUrl ? (
                <a
                  href={config.downloadUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-brand-600 hover:text-brand-700"
                >
                  {config.downloadUrl}
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              ) : (
                'Belum diatur'
              )}
            </dd>
          </div>
        </dl>

        {config.releaseNotes ? (
          <div className="mt-4 rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
              Catatan rilis
            </p>
            <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-600">
              {config.releaseNotes}
            </p>
          </div>
        ) : null}
      </Card>

      <Card className="p-6">
        <div className="flex items-center gap-2">
          <Download className="size-5 text-brand-600" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">Versi & URL update</h2>
            <p className="mt-1 text-sm text-slate-500">
              Kosongkan versi dan URL sekaligus untuk menonaktifkan pengecekan update di aplikasi.
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Input
            label="Versi terbaru aplikasi"
            name="latestVersion"
            value={latestVersion}
            onChange={(event) => setLatestVersion(event.target.value)}
            placeholder="1.0.3"
            hint="Format x.y.z, contoh 1.0.3. Versi tetap diperlukan dan ditampilkan di dialog update."
            maxLength={40}
          />
          <Input
            label="Build number terbaru"
            name="latestBuildNumber"
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={latestBuildNumber}
            onChange={(event) => setLatestBuildNumber(event.target.value)}
            placeholder="4"
            hint="Pengecekan update memakai build number: aplikasi memperbarui jika build di server lebih besar dari build terpasang."
            maxLength={12}
          />
          <div className="sm:col-span-2">
            <Input
              label="URL file APK / toko aplikasi"
              name="downloadUrl"
              type="url"
              value={downloadUrl}
              onChange={(event) => setDownloadUrl(event.target.value)}
              placeholder="https://event.tes123.id/downloads/event-123-1.0.3.apk"
              hint="URL publik file APK (atau link Play Store/App Store). Link download umum /get-app akan mengarah ke URL ini."
              maxLength={1000}
            />
          </div>
          <div className="sm:col-span-2">
            <Textarea
              label="Catatan rilis (opsional)"
              name="releaseNotes"
              value={releaseNotes}
              onChange={(event) => setReleaseNotes(event.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="Tuliskan perubahan penting pada versi ini..."
              hint="Ditampilkan pada dialog update di aplikasi mobile."
            />
          </div>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:col-span-2">
            <input
              type="checkbox"
              checked={required}
              onChange={(event) => setRequired(event.target.checked)}
              className="mt-0.5 size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            />
            <span className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>
                <span className="block text-sm font-medium text-slate-900">
                  Update wajib (tidak bisa ditunda)
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-slate-500">
                  Jika aktif, pengguna hanya bisa menutup dialog update setelah memperbarui
                  aplikasi. Jika nonaktif, pengguna dapat memilih <strong>Nanti</strong>.
                </span>
              </span>
            </span>
          </label>
        </div>

        {error ? (
          <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        ) : null}
      </Card>

      <StickyFormActions>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="size-4" aria-hidden="true" />
          )}
          {mutation.isPending ? 'Menyimpan...' : 'Simpan konfigurasi update'}
        </Button>
      </StickyFormActions>
    </form>
  );
}
