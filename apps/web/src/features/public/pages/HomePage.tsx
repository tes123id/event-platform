import {
  ArrowRight,
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
  Layers3,
  QrCode,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';

const features = [
  {
    icon: CalendarDays,
    title: 'Event dan sesi fleksibel',
    description:
      'Satu event dapat memiliki banyak sesi dengan jadwal, lokasi, dan window check-in sendiri.',
  },
  {
    icon: Users,
    title: 'Registrasi terbuka dan tertutup',
    description:
      'Terima pendaftaran publik, tambah peserta manual, atau import CSV/XLSX dengan preview.',
  },
  {
    icon: QrCode,
    title: 'Satu QR untuk semua sesi',
    description:
      'QR unik per registrasi, token acak yang disimpan sebagai hash, dan dapat dicabut kapan saja.',
  },
  {
    icon: ScanLine,
    title: 'Check-in per sesi',
    description:
      'Scanner kamera dan verifikasi manual dengan proteksi duplikat berbasis unique constraint.',
  },
  {
    icon: BarChart3,
    title: 'Laporan yang konsisten',
    description:
      'Dashboard, report, dan export memakai definisi metrik yang sama agar angka tidak berbeda.',
  },
  {
    icon: ShieldCheck,
    title: 'Multi-tenant dan audit',
    description:
      'Data organisasi terisolasi, permission diperiksa di backend, dan aksi kritis tercatat.',
  },
];

const steps = [
  {
    number: '01',
    title: 'Buat event',
    description: 'Susun informasi event, kategori, lokasi, kuota, dan pengaturan registrasi.',
  },
  {
    number: '02',
    title: 'Kelola peserta',
    description: 'Buka pendaftaran publik atau tambahkan peserta secara manual dan bulk.',
  },
  {
    number: '03',
    title: 'Check-in dan laporan',
    description: 'Scan QR per sesi, pantau kehadiran, lalu export laporan yang siap dibagikan.',
  },
];

export function HomePage() {
  return (
    <div>
      <section className="relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(ellipse_at_top,_rgba(79,70,229,0.12),_transparent_65%)]"
          aria-hidden="true"
        />
        <div className="relative mx-auto grid max-w-7xl gap-12 px-4 pb-16 pt-14 sm:px-6 sm:pt-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:px-8 lg:pb-24">
          <div>
            <Badge variant="brand" dot>
              Fondasi MVP · Fase 8
            </Badge>
            <h1 className="mt-5 max-w-2xl text-4xl font-semibold leading-[1.08] tracking-tight text-slate-950 sm:text-5xl lg:text-6xl">
              Kelola event dan kehadiran dalam{' '}
              <span className="text-brand-600">satu platform.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
              Dari pembuatan event, registrasi peserta, QR tiket, sampai check-in multi-sesi dan
              laporan. Dirancang untuk organisasi, EO, kampus, dan komunitas.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to="/events" className={buttonClasses({ size: 'lg' })}>
                Jelajahi Event
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link to="/app" className={buttonClasses({ variant: 'secondary', size: 'lg' })}>
                Lihat Workspace
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-slate-500">
              {['QR check-in per sesi', 'Tenant isolation', 'Audit trail'].map((item) => (
                <span key={item} className="inline-flex items-center gap-2">
                  <CheckCircle2 className="size-4 text-emerald-500" aria-hidden="true" />
                  {item}
                </span>
              ))}
            </div>
          </div>

          <div className="relative lg:pl-6">
            <div
              className="absolute -inset-6 rounded-[2rem] bg-gradient-to-tr from-brand-200/50 via-sky-100/40 to-transparent blur-2xl"
              aria-hidden="true"
            />
            <Card className="relative overflow-hidden p-0">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-[0.16em] text-slate-400">
                    Event overview
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900">
                    Seminar Teknologi 2027
                  </p>
                </div>
                <Badge variant="success" dot>
                  Published
                </Badge>
              </div>

              <div className="grid grid-cols-3 gap-3 p-5">
                {[
                  { label: 'Registrasi', value: '1.248', tone: 'text-slate-900' },
                  { label: 'Confirmed', value: '1.102', tone: 'text-slate-900' },
                  { label: 'Hadir', value: '864', tone: 'text-brand-600' },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-xl bg-slate-50 p-3">
                    <p className="text-[11px] font-medium text-slate-500">{stat.label}</p>
                    <p className={`mt-1 text-xl font-semibold tracking-tight ${stat.tone}`}>
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="space-y-4 px-5 pb-5">
                <div className="rounded-xl border border-slate-100 p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">Attendance rate</span>
                    <span className="font-semibold text-slate-900">78,4%</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full w-[78%] rounded-full bg-brand-500" />
                  </div>
                  <div className="mt-2 flex justify-between text-[11px] text-slate-400">
                    <span>864 hadir</span>
                    <span>238 belum hadir</span>
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-emerald-50/60 p-3.5">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-white text-emerald-600 shadow-sm">
                    <ScanLine className="size-[18px]" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-emerald-900">Check-in berhasil</p>
                    <p className="truncate text-[11px] text-emerald-700">
                      Andi Pratama · SEMNAS-00042 · Opening Session
                    </p>
                  </div>
                  <Badge variant="success">Valid</Badge>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/60 px-5 py-3 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="size-3.5 text-brand-500" aria-hidden="true" />
                  Preview UI
                </span>
                <span>Data ilustrasi</span>
              </div>
            </Card>
          </div>
        </div>
      </section>

      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-10 sm:grid-cols-3 sm:px-6 lg:px-8">
          {[
            { icon: Building2, value: 'Multi-tenant', label: 'Data organisasi terisolasi' },
            { icon: Layers3, value: 'Multi-sesi', label: 'Kehadiran dicatat per sesi' },
            { icon: QrCode, value: 'Satu QR', label: 'Berlaku untuk seluruh sesi event' },
          ].map((item) => (
            <div key={item.value} className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                <item.icon className="size-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-900">{item.value}</p>
                <p className="text-xs text-slate-500">{item.label}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-600">
            Kemampuan inti
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
            Semua yang dibutuhkan untuk operasional event.
          </h2>
          <p className="mt-3 text-base leading-7 text-slate-600">
            Modul dirancang modular agar bisa dirilis bertahap tanpa mengorbankan integritas data.
          </p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
            <Card
              key={feature.title}
              className="p-5 transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                <feature.icon className="size-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-base font-semibold text-slate-900">{feature.title}</h3>
              <p className="mt-1.5 text-sm leading-6 text-slate-500">{feature.description}</p>
            </Card>
          ))}
        </div>
      </section>

      <section className="bg-slate-950 py-16 text-white sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-300">
                Alur kerja
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
                Dari draft event sampai laporan akhir.
              </h2>
              <p className="mt-4 max-w-md text-base leading-7 text-slate-400">
                Alur yang jelas untuk organizer, staff, dan operator check-in — dengan pembatasan
                akses di setiap langkah.
              </p>
              <Link
                to="/register"
                className={buttonClasses({
                  variant: 'primary',
                  size: 'lg',
                  className: 'mt-7 bg-white text-slate-950 hover:bg-slate-100',
                })}
              >
                Mulai sebagai penyelenggara
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              {steps.map((step) => (
                <div
                  key={step.number}
                  className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur"
                >
                  <span className="text-xs font-semibold tracking-[0.16em] text-brand-300">
                    {step.number}
                  </span>
                  <h3 className="mt-6 text-base font-semibold text-white">{step.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-400">{step.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <Card className="overflow-hidden border-brand-100 bg-gradient-to-br from-brand-50 via-white to-sky-50 p-8 sm:p-10">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <Badge variant="brand">Roadmap 10 minggu</Badge>
              <h2 className="mt-4 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
                MVP siap untuk UAT.
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Fase 8 — hardening, dokumentasi operasional, deployment, admin monitoring, dan reset
                password sudah tersedia. Deployment production memerlukan konfigurasi infrastruktur.
              </p>
            </div>
            <Link to="/app" className={buttonClasses({ size: 'lg' })}>
              Buka Workspace
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </Card>
      </section>
    </div>
  );
}
