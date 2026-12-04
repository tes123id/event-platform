import { Keyboard, QrCode, ScanLine, ShieldCheck, Smartphone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { PageHeader } from '../../../components/ui/PageHeader';

const steps = [
  {
    icon: ScanLine,
    title: 'Pilih event dan sesi',
    description: 'Operator hanya melihat event dan sesi yang ditugaskan.',
  },
  {
    icon: Smartphone,
    title: 'Scan QR dari aplikasi Flutter',
    description:
      'Aplikasi EventPlatform Scanner membaca QR tiket; backend memvalidasi seluruh aturan.',
  },
  {
    icon: ShieldCheck,
    title: 'Verifikasi manual di web',
    description:
      'Cari peserta confirmed dari tab Kehadiran pada detail event bila kamera bermasalah.',
  },
];

export function CheckinPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operasional"
        title="Check-in"
        description="Scanner QR berjalan di aplikasi Flutter. Web menyediakan verifikasi manual, daftar kehadiran, dan koreksi."
        actions={<Badge variant="brand">Fase 6 aktif</Badge>}
      />

      <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <Card className="overflow-hidden">
          <div className="flex aspect-[4/3] flex-col items-center justify-center bg-slate-950 p-8 text-center text-white">
            <div className="relative flex size-32 items-center justify-center rounded-3xl border-2 border-dashed border-white/25">
              <div className="absolute inset-x-4 top-1/2 h-px bg-brand-400/70" />
              <QrCode className="size-16 text-white/30" aria-hidden="true" strokeWidth={1.2} />
            </div>
            <p className="mt-6 text-base font-semibold">Scanner tersedia di aplikasi mobile</p>
            <p className="mt-1 max-w-sm text-sm leading-6 text-slate-400">
              Buka aplikasi EventPlatform Scanner di Android/iOS, login sebagai operator, lalu pilih
              event dan sesi untuk mulai memindai QR peserta.
            </p>
            <Link
              to="/app/events"
              className={buttonClasses({
                size: 'lg',
                className: 'mt-6 bg-white text-slate-950 hover:bg-slate-100',
              })}
            >
              <Keyboard className="size-4" aria-hidden="true" />
              Verifikasi manual di web
            </Link>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-6">
            <div className="flex items-center gap-2">
              <Keyboard className="size-5 text-brand-600" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">Verifikasi manual</h2>
            </div>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Jika kamera tidak tersedia, operator dapat mencari peserta berdasarkan nomor
              registrasi, nama, atau email dari tab Kehadiran pada detail event. Backend tetap
              menjalankan validasi yang sama.
            </p>
            <Link
              to="/app/events"
              className={buttonClasses({ variant: 'secondary', className: 'mt-4' })}
            >
              Pilih event terlebih dahulu
            </Link>
          </Card>

          <Card className="p-6">
            <h2 className="text-base font-semibold text-slate-900">Alur check-in</h2>
            <div className="mt-4 space-y-4">
              {steps.map((step) => (
                <div key={step.title} className="flex gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                    <step.icon className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-medium text-slate-900">{step.title}</p>
                    <p className="mt-0.5 text-xs leading-5 text-slate-500">{step.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
