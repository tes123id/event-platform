import { BarChart3, CheckCircle2, QrCode, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Logo } from '../../../components/ui/Logo';
import { ThemeToggle } from '../../../components/ui/ThemeToggle';
import { useBranding } from '../../branding/BrandingProvider';

interface AuthShellProps {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
}

const highlights = [
  {
    icon: QrCode,
    title: 'QR check-in per sesi',
    description: 'Satu tiket untuk semua sesi event, dengan validasi backend.',
  },
  {
    icon: BarChart3,
    title: 'Laporan yang konsisten',
    description: 'Definisi metrik tunggal untuk dashboard, report, dan export.',
  },
  {
    icon: ShieldCheck,
    title: 'Tenant isolation',
    description: 'Data organisasi terpisah dan otorisasi diperiksa di backend.',
  },
];

export function AuthShell({ eyebrow, title, description, children, footer }: AuthShellProps) {
  const branding = useBranding();

  return (
    <div className="min-h-screen bg-white lg:grid lg:grid-cols-[1.02fr_1fr]">
      <div className="fixed right-4 top-4 z-20 hidden lg:block">
        <ThemeToggle className="bg-white/80 shadow-sm ring-1 ring-slate-200/70 backdrop-blur" />
      </div>
      <aside className="relative hidden overflow-hidden bg-slate-950 p-10 text-white lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div
          className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-brand-500/25 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-32 -left-20 size-96 rounded-full bg-sky-500/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative">
          <Logo tone="light" />
          <div className="mt-16 max-w-lg">
            <Badge className="border-0 bg-white/10 text-brand-200 ring-white/15" dot>
              Platform aktif
            </Badge>
            <h2 className="mt-6 text-4xl font-semibold leading-[1.1] tracking-tight xl:text-5xl">
              Satu platform untuk seluruh siklus event.
            </h2>
            <p className="mt-5 text-base leading-7 text-slate-400">
              Kelola event, sesi, peserta, registrasi, QR, dan kehadiran tanpa berpindah-pindah
              tools.
            </p>
          </div>

          <div className="mt-12 space-y-5">
            {highlights.map((item) => (
              <div key={item.title} className="flex gap-3.5">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-brand-300 ring-1 ring-white/10">
                  <item.icon className="size-[18px]" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-medium text-white">{item.title}</p>
                  <p className="mt-0.5 text-sm leading-6 text-slate-400">{item.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative mt-12 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur">
          <div className="flex items-center gap-2 text-sm font-medium text-white">
            <CheckCircle2 className="size-4 text-emerald-400" aria-hidden="true" />
            Attendance dan scanner aktif
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-400">
            Auth, organisasi, event, registrasi, check-in, dan laporan sudah berjalan.
          </p>
        </div>
      </aside>

      <main className="flex min-h-screen flex-col px-5 py-6 sm:px-10 lg:px-14">
        <div className="flex items-center justify-between gap-3 lg:hidden">
          <Logo />
          <div className="flex items-center gap-1">
            <Link
              to="/"
              className="rounded-lg px-2 py-2 text-sm font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-900"
            >
              Beranda
            </Link>
            <ThemeToggle className="bg-white/80 shadow-sm ring-1 ring-slate-200/70 backdrop-blur" />
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-md">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-600">
              {eyebrow}
            </p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">{title}</h1>
            <p className="mt-2 text-sm leading-6 text-slate-500">{description}</p>

            <div className="mt-8">{children}</div>

            <div className="mt-6 text-sm text-slate-500">{footer}</div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-5 text-xs text-slate-400">
          <span>© 2026 {branding.platformName}</span>
          <div className="flex items-center gap-4">
            <Link to="/terms" className="hover:text-slate-700">
              Ketentuan
            </Link>
            <Link to="/privacy" className="hover:text-slate-700">
              Privasi
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
