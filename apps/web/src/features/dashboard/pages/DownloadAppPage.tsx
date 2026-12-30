import type { PublicMobileAppUpdateConfig } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Download,
  Fingerprint,
  LoaderCircle,
  QrCode,
  RefreshCw,
  Smartphone,
  WifiOff,
} from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PageHeader } from '../../../components/ui/PageHeader';
import { apiFetch } from '../../../lib/api';

const features = [
  {
    icon: QrCode,
    title: 'Scan QR peserta',
    description: 'Check-in cepat dengan kamera, pratinjau peserta sebelum konfirmasi.',
  },
  {
    icon: WifiOff,
    title: 'Mode offline',
    description: 'Check-in tetap tersimpan di perangkat lalu sinkron otomatis saat online.',
  },
  {
    icon: Fingerprint,
    title: 'PassKey perangkat',
    description: 'Login biometrik/PIN dengan kredensial yang tersimpan aman di perangkat.',
  },
];

export function DownloadAppPage() {
  const updateQuery = useQuery({
    queryKey: ['public', 'mobile-app-version'],
    queryFn: async (): Promise<PublicMobileAppUpdateConfig> => {
      const response = await apiFetch<PublicMobileAppUpdateConfig>('/public/mobile-app/version');
      return response.data;
    },
  });

  const update = updateQuery.data;
  const available = Boolean(update?.enabled && update.downloadUrl);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Download App"
        description="Unduh aplikasi mobile Event 123 untuk operator check-in peserta di lapangan."
      />

      {updateQuery.isPending ? (
        <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
          Memuat informasi aplikasi...
        </Card>
      ) : updateQuery.isError ? (
        <Card className="p-6">
          <p className="text-sm text-rose-700">Gagal memuat informasi aplikasi mobile.</p>
          <Button variant="secondary" className="mt-3" onClick={() => void updateQuery.refetch()}>
            <RefreshCw className="size-4" aria-hidden="true" />
            Coba lagi
          </Button>
        </Card>
      ) : !available || !update ? (
        <EmptyState
          icon={Smartphone}
          title="Aplikasi mobile belum tersedia"
          description="Super Admin belum mengatur versi dan URL unduhan aplikasi. Silakan hubungi Super Admin untuk informasi lebih lanjut."
        />
      ) : (
        <>
          <Card className="overflow-hidden">
            <div className="bg-gradient-to-br from-brand-600 via-brand-600 to-sky-500 p-6 text-white sm:p-8">
              <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-4">
                  <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
                    <Smartphone className="size-7" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-white/70">
                      Aplikasi Mobile
                    </p>
                    <h2 className="mt-1 text-2xl font-semibold tracking-tight">Event 123</h2>
                    <p className="mt-1.5 max-w-lg text-sm leading-6 text-white/80">
                      Aplikasi operator untuk check-in peserta event menggunakan QR code.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Badge className="border-0 bg-white/15 text-white ring-white/20">
                        Versi {update.latestVersion}
                      </Badge>
                      <Badge className="border-0 bg-white/15 text-white ring-white/20">
                        Build {update.latestBuildNumber ?? '-'}
                      </Badge>
                    </div>
                  </div>
                </div>
                <a
                  href={update.downloadUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonClasses({
                    variant: 'secondary',
                    size: 'lg',
                    className: 'w-full shrink-0 sm:w-auto',
                  })}
                >
                  <Download className="size-5" aria-hidden="true" />
                  Download Aplikasi
                </a>
              </div>
            </div>

            {update.releaseNotes ? (
              <div className="border-t border-slate-100 p-5 sm:p-6">
                <h3 className="text-sm font-semibold text-slate-900">Catatan rilis</h3>
                <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600">
                  {update.releaseNotes}
                </p>
              </div>
            ) : null}
          </Card>

          <div className="grid gap-4 md:grid-cols-3">
            {features.map((feature) => (
              <Card key={feature.title} className="p-5">
                <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <feature.icon className="size-5" aria-hidden="true" />
                </span>
                <h3 className="mt-3 text-sm font-semibold text-slate-900">{feature.title}</h3>
                <p className="mt-1.5 text-sm leading-6 text-slate-500">{feature.description}</p>
              </Card>
            ))}
          </div>

          <Card className="p-6">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="size-5 text-emerald-600" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">Cara memasang</h2>
            </div>
            <ol className="mt-4 space-y-3 text-sm leading-6 text-slate-600">
              <li className="flex gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                  1
                </span>
                Tekan tombol{' '}
                <strong className="font-semibold text-slate-900">Download Aplikasi</strong> untuk
                membuka tautan unduhan di tab baru.
              </li>
              <li className="flex gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                  2
                </span>
                Android: unduh file APK, izinkan pemasangan dari sumber browser bila diminta, lalu
                buka file untuk memasang aplikasi. iOS: ikuti tautan App Store bila tersedia.
              </li>
              <li className="flex gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                  3
                </span>
                Buka aplikasi <strong className="font-semibold text-slate-900">Event 123</strong>,
                lalu login memakai akun operator yang sudah disetujui.
              </li>
            </ol>
          </Card>
        </>
      )}
    </div>
  );
}
