import {
  Building2,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  UserCircle2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Logo } from '../../components/ui/Logo';
import { ThemeToggle } from '../../components/ui/ThemeToggle';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useAuth } from '../../features/auth/AuthProvider';
import { useBranding } from '../../features/branding/BrandingProvider';
import { DashboardContextSwitcher } from '../../features/dashboard/components/DashboardContextSwitcher';
import { NotificationBell } from '../../features/notifications/components/NotificationBell';
import { GlobalSearchDialog } from '../../features/search/components/GlobalSearchDialog';
import { cn } from '../../lib/cn';

export interface NavItem {
  label: string;
  to?: string;
  icon?: ComponentType<{ className?: string }>;
  end?: boolean;
  activeTab?: string;
  activeMatch?: Array<{ path: string; tab?: string }>;
  children?: NavItem[];
}

interface AppShellProps {
  navItems: NavItem[];
  variant: 'user' | 'admin';
  workspaceRole?: string;
  sidebarContext?: {
    title: string;
    subtitle: string;
  };
  children: ReactNode;
}

export function AppShell({
  navItems,
  variant,
  workspaceRole,
  sidebarContext,
  children,
}: AppShellProps) {
  const { user, logout } = useAuth();
  const branding = useBranding();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [accountOpen, setAccountOpen] = useState(false);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const accountRef = useRef<HTMLDivElement>(null);

  const variantLabel = variant === 'admin' ? 'Admin Platform' : 'Workspace Organisasi';
  const knownTabs = new Set([
    'overview',
    'sessions',
    'participants',
    'attendance',
    'staff',
    'fields',
    'certificates',
    'ticket_cards',
    'invitation_cards',
    'announcements',
  ]);
  const tabParam = new URLSearchParams(location.search).get('tab') ?? 'overview';
  const currentTab = knownTabs.has(tabParam) ? tabParam : 'overview';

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

    if (pathMatches) {
      if (item.activeTab) {
        if (item.activeTab === currentTab) {
          return true;
        }
      } else {
        const queryTab = new URLSearchParams(query).get('tab');
        if (queryTab ? queryTab === currentTab : true) {
          return true;
        }
      }
    }

    return Boolean(
      item.activeMatch?.some(
        (match) => match.path === location.pathname && (!match.tab || match.tab === currentTab),
      ),
    );
  }

  const currentNav = navItems
    .flatMap((item) => [item, ...(item.children ?? [])])
    .find((item) => isNavActive(item));
  const currentPageLabel = location.pathname.endsWith('/profile')
    ? 'Profil dan keamanan'
    : (currentNav?.label ?? 'Dashboard');

  async function confirmLogout() {
    setLoggingOut(true);
    try {
      await logout();
      setLogoutDialogOpen(false);
    } finally {
      setLoggingOut(false);
    }
  }

  function toggleGroup(label: string) {
    setCollapsedGroups((current) => ({ ...current, [label]: !current[label] }));
  }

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
          'fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:translate-x-0 print:hidden',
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

        {sidebarContext ? (
          <div className="px-5 pt-5">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
              <p className="whitespace-normal break-words text-base font-semibold leading-6 text-slate-900">
                {sidebarContext.title}
              </p>
              <p className="mt-0.5 text-[11px] leading-5 text-slate-500">
                {sidebarContext.subtitle}
              </p>
            </div>
          </div>
        ) : null}

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5" aria-label="Navigasi utama">
          {navItems.map((item) => {
            const children = item.children;

            if (children) {
              const groupActive = children.some((child) => isNavActive(child));
              const groupOpen = !collapsedGroups[item.label];

              return (
                <div key={item.label}>
                  <button
                    type="button"
                    onClick={() => toggleGroup(item.label)}
                    aria-expanded={groupOpen}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                      groupActive
                        ? 'text-brand-700'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                    )}
                  >
                    {item.icon ? (
                      <item.icon className="size-[18px] shrink-0" aria-hidden="true" />
                    ) : null}
                    <span className="flex-1 text-left">{item.label}</span>
                    <ChevronDown
                      className={cn(
                        'size-4 shrink-0 transition-transform',
                        groupOpen && 'rotate-180',
                      )}
                      aria-hidden="true"
                    />
                  </button>
                  {groupOpen ? (
                    <div className="ml-4 mt-0.5 space-y-0.5 border-l border-slate-200 pl-2">
                      {children.map((child) => (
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
                  ) : null}
                </div>
              );
            }

            return (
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
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-4">
          <p className="px-3 text-[11px] text-slate-400">{branding.platformName}</p>
        </div>
      </aside>

      <div className="lg:pl-72 print:pl-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/85 px-4 backdrop-blur-md sm:px-6 print:hidden">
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
              <span className="font-medium text-slate-900">{currentPageLabel}</span>
            </div>
          ) : (
            <>
              <DashboardContextSwitcher />
              <div className="hidden items-center gap-2 text-sm text-slate-400 sm:flex md:hidden">
                <span className="font-medium text-slate-500">{variantLabel}</span>
                <span>/</span>
                <span className="font-medium text-slate-900">{currentPageLabel}</span>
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
            <ThemeToggle />
            <NotificationBell />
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
                    {variant === 'user' ? (
                      <AccountLink
                        to="/app"
                        icon={LayoutDashboard}
                        label="Dashboard"
                        onClick={() => setAccountOpen(false)}
                      />
                    ) : null}
                    <AccountLink
                      to={variant === 'admin' ? '/admin/profile' : '/app/profile'}
                      icon={UserCircle2}
                      label="Profil dan keamanan"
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
                        setLogoutDialogOpen(true);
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

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 print:max-w-none print:p-0">
          {children}
        </main>
      </div>

      <ConfirmDialog
        open={logoutDialogOpen}
        title="Keluar dari akun?"
        description="Sesi pada perangkat ini akan dicabut. Anda perlu login kembali untuk mengakses workspace."
        confirmLabel="Keluar"
        variant="danger"
        busy={loggingOut}
        onClose={() => setLogoutDialogOpen(false)}
        onConfirm={() => void confirmLogout()}
      />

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
