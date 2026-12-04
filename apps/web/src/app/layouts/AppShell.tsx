import { Bell, ChevronDown, LogOut, Menu, Search, ShieldCheck, UserCircle2, X } from 'lucide-react';
import { useState, type ComponentType, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { Logo } from '../../components/ui/Logo';
import { useAuth } from '../../features/auth/AuthProvider';
import { cn } from '../../lib/cn';

export interface NavItem {
  label: string;
  to: string;
  icon: ComponentType<{ className?: string }>;
  end?: boolean;
}

interface AppShellProps {
  navItems: NavItem[];
  variant: 'user' | 'admin';
  children: ReactNode;
}

export function AppShell({ navItems, variant, children }: AppShellProps) {
  const { user, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const variantLabel = variant === 'admin' ? 'Admin Platform' : 'Workspace Organisasi';
  const variantBadge = user?.isSuperAdmin
    ? 'Super Admin'
    : variant === 'admin'
      ? 'Admin'
      : 'Organizer';
  const displayName = user?.name ?? 'Tim Fondasi';

  return (
    <div className="min-h-screen bg-slate-50">
      <div
        className={cn(
          'fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-sm transition-opacity lg:hidden',
          sidebarOpen ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
        aria-hidden="true"
        onClick={() => setSidebarOpen(false)}
      />

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5">
          <Logo to={variant === 'admin' ? '/admin' : '/app'} />
          <button
            type="button"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Tutup menu"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="px-5 pt-5">
          <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/70">
            {variant === 'admin' ? (
              <ShieldCheck className="size-4 text-brand-600" aria-hidden="true" />
            ) : (
              <span className="flex size-7 items-center justify-center rounded-lg bg-brand-600 text-xs font-semibold text-white">
                OR
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900">{variantLabel}</p>
              <p className="truncate text-[11px] text-slate-500">{variantBadge}</p>
            </div>
            <ChevronDown className="ml-auto size-4 shrink-0 text-slate-400" aria-hidden="true" />
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5" aria-label="Navigasi utama">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                )
              }
            >
              <item.icon className="size-[18px] shrink-0" aria-hidden="true" />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-100 p-4">
          <div className="rounded-xl bg-slate-900 p-4 text-white">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-300">
              Fase 7
            </p>
            <p className="mt-1 text-sm font-medium">Dashboard dan laporan</p>
            <p className="mt-1 text-xs leading-5 text-slate-400">
              Dashboard analitik, laporan event, audit log, dan export CSV/XLSX sudah aktif.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-3 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <LogOut className="size-4" aria-hidden="true" />
            Keluar
          </button>
        </div>
      </aside>

      <div className="lg:pl-72">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/85 px-4 backdrop-blur-md sm:px-6">
          <button
            type="button"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden"
            onClick={() => setSidebarOpen(true)}
            aria-label="Buka menu"
          >
            <Menu className="size-5" />
          </button>

          <div className="hidden items-center gap-2 text-sm text-slate-400 sm:flex">
            <span className="font-medium text-slate-500">
              {variant === 'admin' ? 'Platform' : 'Organisasi'}
            </span>
            <span>/</span>
            <span className="font-medium text-slate-900">
              {variant === 'admin' ? 'Admin' : 'Dashboard'}
            </span>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              className="hidden h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-500 sm:flex"
              aria-label="Pencarian belum aktif"
              title="Pencarian akan aktif setelah modul data tersedia"
            >
              <Search className="size-4" aria-hidden="true" />
              Cari
              <kbd className="ml-3 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-400">
                /
              </kbd>
            </button>
            <button
              type="button"
              className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              aria-label="Notifikasi"
            >
              <Bell className="size-5" />
              <span className="absolute right-2 top-2 size-1.5 rounded-full bg-brand-500 ring-2 ring-white" />
            </button>
            <div className="ml-1 flex items-center gap-2 rounded-lg border border-slate-200 bg-white py-1 pl-1 pr-2.5">
              <span className="flex size-7 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                <UserCircle2 className="size-5" aria-hidden="true" />
              </span>
              <div className="hidden text-left sm:block">
                <p className="max-w-32 truncate text-xs font-semibold leading-4 text-slate-900">
                  {displayName}
                </p>
                <p className="text-[10px] leading-4 text-slate-500">{variantBadge}</p>
              </div>
              <ChevronDown className="size-3.5 text-slate-400" aria-hidden="true" />
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      </div>
    </div>
  );
}
