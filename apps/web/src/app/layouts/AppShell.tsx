import {
  Bell,
  Building2,
  Check,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  UserCircle2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Logo } from '../../components/ui/Logo';
import { useAuth } from '../../features/auth/AuthProvider';
import { DashboardContextSwitcher } from '../../features/dashboard/components/DashboardContextSwitcher';
import { GlobalSearchDialog } from '../../features/search/components/GlobalSearchDialog';
import { cn } from '../../lib/cn';

export interface NavItem {
  label: string;
  to?: string;
  icon?: ComponentType<{ className?: string }>;
  end?: boolean;
  activeTab?: string;
  children?: NavItem[];
}

interface AppShellProps {
  navItems: NavItem[];
  variant: 'user' | 'admin';
  workspaceRole?: string;
  children: ReactNode;
}

export function AppShell({ navItems, variant, workspaceRole, children }: AppShellProps) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [accountOpen, setAccountOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);

  const workspaceOptions = user?.isSuperAdmin
    ? [
        {
          label: 'Admin Platform',
          description: 'Moderasi, monitoring, dan audit',
          to: '/admin',
          icon: ShieldCheck,
          active: variant === 'admin',
        },
        {
          label: 'Workspace Organisasi',
          description: 'Event, peserta, dan operasional',
          to: '/app',
          icon: Building2,
          active: variant === 'user',
        },
      ]
    : [];

  const currentWorkspace = workspaceOptions.find((option) => option.active);
  const variantLabel =
    currentWorkspace?.label ?? (variant === 'admin' ? 'Admin Platform' : 'Workspace Organisasi');
  const currentTab = new URLSearchParams(location.search).get('tab') ?? 'overview';

  function isNavActive(item: NavItem): boolean {
    if (!item.to) {
      return false;
    }

    const [path, query = ''] = item.to.split('?');
    if (!path) {
      return false;
    }

    const pathMatches = item.end
      ? location.pathname === path
      : location.pathname === path || location.pathname.startsWith(`${path}/`);

    if (!pathMatches) {
      return false;
    }

    if (item.activeTab) {
      return item.activeTab === currentTab;
    }

    const queryTab = new URLSearchParams(query).get('tab');
    return queryTab ? queryTab === currentTab : true;
  }

  const currentNav = navItems
    .flatMap((item) => [item, ...(item.children ?? [])])
    .find((item) => isNavActive(item));

  useEffect(() => {
    if (!workspaceOpen) {
      return;
    }

    function handlePointerDown(event: MouseEvent) {
      if (!workspaceRef.current?.contains(event.target as Node)) {
        setWorkspaceOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setWorkspaceOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [workspaceOpen]);

  useEffect(() => {
    if (!accountOpen) {
      return;
    }

    function handlePointerDown(event: MouseEvent) {
      if (!accountRef.current?.contains(event.target as Node)) {
        setAccountOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setAccountOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountOpen]);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;

      if (event.key === '/' && !typing) {
        event.preventDefault();
        setSearchOpen(true);
      }
    }

    document.addEventListener('keydown', handleShortcut);
    return () => document.removeEventListener('keydown', handleShortcut);
  }, []);

  const variantBadge =
    workspaceRole ??
    (user?.isSuperAdmin ? 'Super Admin' : variant === 'admin' ? 'Admin' : 'Organizer');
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
          <div ref={workspaceRef} className="relative">
            {workspaceOptions.length > 1 ? (
              <>
                <button
                  type="button"
                  onClick={() => setWorkspaceOpen((current) => !current)}
                  aria-haspopup="menu"
                  aria-expanded={workspaceOpen}
                  className="flex w-full items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-left ring-1 ring-slate-200/70 transition-colors hover:bg-slate-100"
                >
                  {variant === 'admin' ? (
                    <ShieldCheck className="size-4 shrink-0 text-brand-600" aria-hidden="true" />
                  ) : (
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-xs font-semibold text-white">
                      OR
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-slate-900">
                      {variantLabel}
                    </span>
                    <span className="block truncate text-[11px] text-slate-500">
                      {variant === 'admin' ? 'Super Admin' : 'Ganti workspace'}
                    </span>
                  </span>
                  <ChevronDown
                    className={cn(
                      'size-4 shrink-0 text-slate-400 transition-transform',
                      workspaceOpen && 'rotate-180',
                    )}
                    aria-hidden="true"
                  />
                </button>

                {workspaceOpen ? (
                  <div
                    role="menu"
                    className="absolute left-0 right-0 z-50 mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
                  >
                    <p className="border-b border-slate-100 px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      Pindah workspace
                    </p>
                    <div className="p-1.5">
                      {workspaceOptions.map((option) => (
                        <Link
                          key={option.to}
                          to={option.to}
                          role="menuitem"
                          onClick={() => {
                            setWorkspaceOpen(false);
                            setSidebarOpen(false);
                          }}
                          className={cn(
                            'flex items-center gap-2.5 rounded-lg px-2.5 py-2 transition-colors',
                            option.active
                              ? 'bg-brand-50 text-brand-700'
                              : 'text-slate-600 hover:bg-slate-50',
                          )}
                        >
                          <option.icon className="size-4 shrink-0" aria-hidden="true" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">
                              {option.label}
                            </span>
                            <span className="block truncate text-[11px] text-slate-400">
                              {option.description}
                            </span>
                          </span>
                          {option.active ? (
                            <Check className="size-4 shrink-0" aria-hidden="true" />
                          ) : null}
                        </Link>
                      ))}
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/70">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-xs font-semibold text-white">
                  OR
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900">{variantLabel}</p>
                  <p className="truncate text-[11px] text-slate-500">{variantBadge}</p>
                </div>
              </div>
            )}
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5" aria-label="Navigasi utama">
          {navItems.map((item) =>
            item.children ? (
              <div key={item.label} className="pt-3">
                <div className="flex items-center gap-2.5 px-3 pb-1 text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                  {item.icon ? <item.icon className="size-3.5" aria-hidden="true" /> : null}
                  {item.label}
                </div>
                <div className="ml-4 space-y-0.5 border-l border-slate-200 pl-2">
                  {item.children.map((child) => (
                    <Link
                      key={child.to ?? child.label}
                      to={child.to ?? '#'}
                      onClick={() => setSidebarOpen(false)}
                      aria-current={isNavActive(child) ? 'page' : undefined}
                      className={cn(
                        'flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors',
                        isNavActive(child)
                          ? 'bg-brand-50 text-brand-700'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                      )}
                    >
                      {child.icon ? (
                        <child.icon className="size-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <span className="size-1.5 shrink-0 rounded-full bg-current opacity-40" />
                      )}
                      {child.label}
                    </Link>
                  ))}
                </div>
              </div>
            ) : (
              <Link
                key={item.to ?? item.label}
                to={item.to ?? '/app'}
                onClick={() => setSidebarOpen(false)}
                aria-current={isNavActive(item) ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                  isNavActive(item)
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                )}
              >
                {item.icon ? (
                  <item.icon className="size-[18px] shrink-0" aria-hidden="true" />
                ) : null}
                {item.label}
              </Link>
            ),
          )}
        </nav>

        <div className="border-t border-slate-100 p-4">
          <p className="px-3 text-[11px] text-slate-400">EventPlatform MVP · Fase 8</p>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-2 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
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

          {variant === 'admin' ? (
            <div className="hidden items-center gap-2 text-sm text-slate-400 sm:flex">
              <span className="font-medium text-slate-500">{variantLabel}</span>
              <span>/</span>
              <span className="font-medium text-slate-900">{currentNav?.label ?? 'Dashboard'}</span>
            </div>
          ) : (
            <>
              <DashboardContextSwitcher />
              <div className="hidden items-center gap-2 text-sm text-slate-400 sm:flex md:hidden">
                <span className="font-medium text-slate-500">{variantLabel}</span>
                <span>/</span>
                <span className="font-medium text-slate-900">
                  {currentNav?.label ?? 'Dashboard'}
                </span>
              </div>
            </>
          )}

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-500 hover:border-slate-300 hover:text-slate-700 sm:px-3"
              aria-label="Buka pencarian"
            >
              <Search className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Cari</span>
              <kbd className="ml-3 hidden rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-400 sm:inline">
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
            <div ref={accountRef} className="relative ml-1">
              <button
                type="button"
                onClick={() => setAccountOpen((current) => !current)}
                aria-haspopup="menu"
                aria-expanded={accountOpen}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white py-1 pl-1 pr-2.5 transition-colors hover:border-slate-300 hover:bg-slate-50"
              >
                <span className="flex size-7 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                  <UserCircle2 className="size-5" aria-hidden="true" />
                </span>
                <div className="hidden text-left sm:block">
                  <p className="max-w-32 truncate text-xs font-semibold leading-4 text-slate-900">
                    {displayName}
                  </p>
                  <p className="text-[10px] leading-4 text-slate-500">{variantBadge}</p>
                </div>
                <ChevronDown
                  className={cn(
                    'size-3.5 text-slate-400 transition-transform',
                    accountOpen && 'rotate-180',
                  )}
                  aria-hidden="true"
                />
              </button>

              {accountOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
                >
                  <div className="border-b border-slate-100 px-4 py-3">
                    <p className="truncate text-sm font-semibold text-slate-900">{displayName}</p>
                    <p className="truncate text-xs text-slate-500">{user?.email}</p>
                  </div>
                  <div className="p-1.5">
                    <AccountLink
                      to={variant === 'admin' ? '/admin' : '/app'}
                      icon={LayoutDashboard}
                      label={variant === 'admin' ? 'Kembali ke workspace' : 'Dashboard'}
                      onClick={() => setAccountOpen(false)}
                    />
                    <AccountLink
                      to="/app/profile"
                      icon={UserCircle2}
                      label="Profil dan keamanan"
                      onClick={() => setAccountOpen(false)}
                    />
                    <AccountLink
                      to={variant === 'admin' ? '/admin/settings' : '/app/settings'}
                      icon={Settings}
                      label="Pengaturan"
                      onClick={() => setAccountOpen(false)}
                    />
                    {user?.isSuperAdmin ? (
                      <AccountLink
                        to={variant === 'admin' ? '/app' : '/admin'}
                        icon={variant === 'admin' ? Building2 : ShieldCheck}
                        label={
                          variant === 'admin'
                            ? 'Pindah ke Workspace Organisasi'
                            : 'Pindah ke Admin Platform'
                        }
                        onClick={() => setAccountOpen(false)}
                      />
                    ) : null}
                  </div>
                  <div className="border-t border-slate-100 p-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        void logout();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    >
                      <LogOut className="size-4" aria-hidden="true" />
                      Keluar
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      </div>

      <GlobalSearchDialog
        open={searchOpen}
        variant={variant}
        query={searchQuery}
        onQuery={setSearchQuery}
        onClose={() => {
          setSearchOpen(false);
          setSearchQuery('');
        }}
      />
    </div>
  );
}

function AccountLink({
  to,
  icon: Icon,
  label,
  onClick,
}: {
  to: string;
  icon: ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
}) {
  return (
    <Link
      to={to}
      role="menuitem"
      onClick={onClick}
      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
    >
      <Icon className="size-4" aria-hidden="true" />
      {label}
    </Link>
  );
}
