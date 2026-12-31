import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AuthUser, UserStatus } from '@event-platform/shared';
import { USER_STATUSES } from '@event-platform/shared';
import {
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  MoreVertical,
  Search,
  ShieldAlert,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Badge, type BadgeVariant } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';
import { useQueryFilters, useQueryNumberState, useQueryState } from '../../../lib/use-query-state';
import { useAuth } from '../../auth/AuthProvider';
import type { AdminDashboardData, AdminUserListData, ModerationAction } from '../types';

const statusBadge: Record<UserStatus, BadgeVariant> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  suspended: 'neutral',
};

const statusLabels: Record<UserStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  suspended: 'Suspended',
};

const actionLabels: Record<ModerationAction, string> = {
  approve: 'Setujui akun',
  reject: 'Tolak akun',
  suspend: 'Tangguhkan akun',
  reactivate: 'Aktifkan kembali',
};

const actionConfirmLabels: Record<ModerationAction, string> = {
  approve: 'Setujui',
  reject: 'Tolak',
  suspend: 'Tangguhkan',
  reactivate: 'Aktifkan',
};

const actionSuccessMessages: Record<ModerationAction, string> = {
  approve: 'Akun berhasil disetujui.',
  reject: 'Akun berhasil ditolak.',
  suspend: 'Akun berhasil ditangguhkan.',
  reactivate: 'Akun berhasil diaktifkan kembali.',
};

function requiresReason(action: ModerationAction) {
  return action === 'reject' || action === 'suspend';
}

function initials(name: string) {
  return name
    .split(' ')
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

type AdminUsersMode = 'moderation' | 'list';

export function AdminUsersPage({ mode = 'list' }: { mode?: AdminUsersMode }) {
  const toast = useToast();
  const { user: currentUser } = useAuth();
  const updateFilters = useQueryFilters();
  const [statusParam] = useQueryState('status');
  const [searchParam] = useQueryState('search');
  const [page, setPage] = useQueryNumberState('page');
  const statusFilter = USER_STATUSES.includes(statusParam as UserStatus)
    ? (statusParam as UserStatus)
    : '';
  const effectiveStatusFilter = mode === 'moderation' ? 'pending' : statusFilter;
  const [searchInput, setSearchInput] = useState(searchParam);
  const [dialog, setDialog] = useState<{ user: AuthUser; action: ModerationAction } | null>(null);
  const [permissionDialog, setPermissionDialog] = useState<{
    user: AuthUser;
    canCreateOrganization: boolean;
    maxOrganizations: number | null; // null = unlimited
    maxActiveEvents: number | null; // null = unlimited
    maxOrgUnlimited: boolean;
    maxEventsUnlimited: boolean;
  } | null>(null);
  const [detailUserId, setDetailUserId] = useState<string | null>(null);
  const [adminAccessTarget, setAdminAccessTarget] = useState<AuthUser | null>(null);
  const [revokeAdminTarget, setRevokeAdminTarget] = useState<AuthUser | null>(null);
  const [openMenu, setOpenMenu] = useState<{
    userId: string;
    top: number;
    right: number;
    upward?: boolean;
  } | null>(null);
  const [reason, setReason] = useState('');
  const queryClient = useQueryClient();
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (menuRef.current?.contains(target)) return;
      if ((target as HTMLElement).closest?.('[data-user-menu-trigger="true"]')) return;
      setOpenMenu(null);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpenMenu(null);
    }
    function onScroll() {
      setOpenMenu(null);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [openMenu]);

  const usersQuery = useQuery({
    queryKey: [
      'admin',
      'users',
      { status: effectiveStatusFilter, search: searchParam, page, mode },
    ],
    queryFn: async (): Promise<AdminUserListData> => {
      const params = new URLSearchParams({
        page: String(page),
        limit: '20',
      });

      if (effectiveStatusFilter) {
        params.set('status', effectiveStatusFilter);
      }

      if (searchParam) {
        params.set('search', searchParam);
      }

      const response = await apiFetch<{ items: AuthUser[] }>(`/admin/users?${params.toString()}`);

      return {
        items: response.data.items,
        meta: response.meta ?? {
          page,
          limit: 20,
          total: response.data.items.length,
          totalPages: 1,
        },
      };
    },
  });

  const dashboardQuery = useQuery({
    queryKey: ['admin', 'dashboard'],
    queryFn: async (): Promise<AdminDashboardData> => {
      const response = await apiFetch<AdminDashboardData>('/admin/dashboard');
      return response.data;
    },
  });

  const moderationMutation = useMutation({
    mutationFn: async (input: { user: AuthUser; action: ModerationAction; reason?: string }) => {
      const response = await apiFetch<{ user: AuthUser }>(
        `/admin/users/${input.user.id}/${input.action}`,
        {
          method: 'POST',
          body: input.reason ? JSON.stringify({ reason: input.reason }) : undefined,
        },
      );

      return response.data.user;
    },
    onSuccess: (_user, input) => {
      toast.success(actionSuccessMessages[input.action]);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
      setDialog(null);
      setReason('');
    },
  });

  function openDialog(user: AuthUser, action: ModerationAction) {
    setReason('');
    moderationMutation.reset();
    setDialog({ user, action });
  }

  const permissionMutation = useMutation({
    mutationFn: async (input: {
      user: AuthUser;
      canCreateOrganization: boolean;
      maxOrganizations: number | null;
      maxActiveEvents: number | null;
    }): Promise<AuthUser> => {
      const response = await apiFetch<{ user: AuthUser }>(
        `/admin/users/${input.user.id}/organization-permission`,
        {
          method: 'POST',
          body: JSON.stringify({
            canCreateOrganization: input.canCreateOrganization,
            maxOrganizations: input.canCreateOrganization ? input.maxOrganizations : null,
            maxActiveEvents: input.canCreateOrganization ? input.maxActiveEvents : null,
          }),
        },
      );

      return response.data.user;
    },
    onSuccess: (_user, input) => {
      toast.success(
        input.canCreateOrganization
          ? 'Izin & kuota organisasi berhasil disimpan.'
          : 'Izin membuat organisasi dicabut.',
      );
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'user-detail'] });
      setPermissionDialog(null);
    },
  });

  const grantAdminMutation = useMutation({
    mutationFn: async (user: AuthUser): Promise<AuthUser> => {
      const response = await apiFetch<{ user: AuthUser }>(`/admin/users/${user.id}/grant-admin`, {
        method: 'POST',
      });
      return response.data.user;
    },
    onSuccess: (user) => {
      toast.success(`Akses admin berhasil diberikan ke ${user.name}.`);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'user-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
      setAdminAccessTarget(null);
    },
  });

  const revokeAdminMutation = useMutation({
    mutationFn: async (user: AuthUser): Promise<AuthUser> => {
      const response = await apiFetch<{ user: AuthUser }>(`/admin/users/${user.id}/revoke-admin`, {
        method: 'POST',
      });
      return response.data.user;
    },
    onSuccess: (user) => {
      toast.success(`Akses admin ${user.name} berhasil dicabut.`);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'user-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
      setRevokeAdminTarget(null);
    },
  });

  const userDetailQuery = useQuery({
    queryKey: ['admin', 'user-detail', detailUserId],
    enabled: Boolean(detailUserId),
    queryFn: async () => {
      const response = await apiFetch<{
        user: AuthUser & { ownedOrganizationsCount: number; ownedActiveEventsCount: number };
      }>(`/admin/users/${detailUserId}`);
      return response.data.user;
    },
  });

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateFilters({ search: searchInput.trim(), page: null });
  }

  function changeStatus(value: string) {
    updateFilters({ status: value, page: null });
  }

  function submitModeration() {
    if (!dialog) {
      return;
    }

    if (requiresReason(dialog.action) && reason.trim().length < 3) {
      return;
    }

    moderationMutation.mutate({
      user: dialog.user,
      action: dialog.action,
      reason: requiresReason(dialog.action) ? reason.trim() : undefined,
    });
  }

  const data = usersQuery.data;
  const counts = dashboardQuery.data?.users;
  const errorMessage =
    moderationMutation.error instanceof ApiError
      ? moderationMutation.error.message
      : moderationMutation.error
        ? 'Aksi moderasi gagal.'
        : null;
  const permissionError =
    permissionMutation.error instanceof ApiError
      ? permissionMutation.error.message
      : permissionMutation.error
        ? 'Gagal mengubah izin pembuatan organisasi.'
        : null;

  const isModeration = mode === 'moderation';

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin Platform"
        title={isModeration ? 'Moderasi Pengguna' : 'List Pengguna'}
        description={
          isModeration
            ? 'Tinjau pendaftaran akun penyelenggara yang menunggu persetujuan.'
            : 'Kelola dan pantau seluruh akun pengguna, status, serta izin pembuatan organisasi.'
        }
        actions={
          <Badge variant="brand">
            {isModeration ? 'Antrian pending' : `${data?.meta.total ?? '—'} pengguna`}
          </Badge>
        }
      />

      {!isModeration ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Total', value: counts?.total, icon: Users, variant: 'neutral' as const },
            {
              label: 'Pending',
              value: counts?.pending,
              icon: UserCheck,
              variant: 'warning' as const,
            },
            {
              label: 'Approved',
              value: counts?.approved,
              icon: UserCheck,
              variant: 'success' as const,
            },
            {
              label: 'Suspended',
              value: counts?.suspended,
              icon: ShieldAlert,
              variant: 'neutral' as const,
            },
          ].map((item) => (
            <Card key={item.label} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="flex size-9 items-center justify-center rounded-xl bg-slate-50 text-slate-600">
                  <item.icon className="size-4" aria-hidden="true" />
                </span>
                <Badge variant={item.variant}>{item.label}</Badge>
              </div>
              <p className="mt-3 text-2xl font-semibold tracking-tight text-slate-900">
                {item.value ?? '—'}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {item.label === 'Total' ? 'Seluruh akun' : `Akun ${item.label.toLowerCase()}`}
              </p>
            </Card>
          ))}
        </div>
      ) : null}

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <form
            onSubmit={submitSearch}
            className="flex w-full flex-col gap-2 sm:flex-row lg:max-w-xl"
          >
            <label className="relative block flex-1">
              <span className="sr-only">Cari pengguna</span>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Cari nama atau email..."
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
              />
            </label>
            <Button type="submit" variant="secondary" size="md">
              Cari
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            {!isModeration ? (
              <SearchableSelect
                value={statusFilter}
                onChange={changeStatus}
                options={[
                  { value: '', label: 'Semua status' },
                  ...USER_STATUSES.map((status) => ({
                    value: status,
                    label: statusLabels[status],
                  })),
                ]}
                searchPlaceholder="Cari status..."
                ariaLabel="Filter status"
                className="w-40"
              />
            ) : (
              <Badge variant="warning">Status: Pending</Badge>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                updateFilters({ search: null, page: null, status: isModeration ? null : null });
                setSearchInput('');
              }}
            >
              Reset
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-[0.12em] text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Pengguna
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Terdaftar
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {usersQuery.isPending ? (
                <tr>
                  <td colSpan={4} className="px-4 py-12 text-center text-sm text-slate-500">
                    <span className="inline-flex items-center gap-2">
                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      Memuat pengguna...
                    </span>
                  </td>
                </tr>
              ) : usersQuery.isError ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8">
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
                      Gagal memuat pengguna. Pastikan API dan database berjalan.
                      <button
                        type="button"
                        onClick={() => void usersQuery.refetch()}
                        className="ml-2 font-semibold underline"
                      >
                        Coba lagi
                      </button>
                    </div>
                  </td>
                </tr>
              ) : data && data.items.length > 0 ? (
                data.items.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-xs font-semibold text-brand-700">
                          {initials(user.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">{user.name}</p>
                          <p className="truncate text-xs text-slate-500">{user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusBadge[user.status]}>{statusLabels[user.status]}</Badge>
                      {user.isSuperAdmin ? (
                        <Badge variant="brand" className="mt-1">
                          Super Admin
                        </Badge>
                      ) : null}
                      {user.canCreateOrganization && !user.isSuperAdmin ? (
                        <Badge variant="brand" className="mt-1">
                          Buat organisasi
                        </Badge>
                      ) : null}
                      {user.suspensionReason ? (
                        <p className="mt-1 max-w-48 truncate text-[11px] text-slate-400">
                          {user.suspensionReason}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(user.createdAt).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end">
                        {user.isSuperAdmin &&
                        !(currentUser?.isEnvSuperAdmin && user.id !== currentUser.id) ? (
                          <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-500">
                            Protected
                          </span>
                        ) : (
                          <button
                            type="button"
                            aria-haspopup="menu"
                            aria-expanded={openMenu?.userId === user.id}
                            aria-label={`Aksi untuk ${user.name}`}
                            data-user-menu-trigger="true"
                            onClick={(event) => {
                              const rect = (
                                event.currentTarget as HTMLButtonElement
                              ).getBoundingClientRect();
                              const spaceBelow = window.innerHeight - rect.bottom;
                              const openUpward = spaceBelow < 260;
                              setOpenMenu((current) =>
                                current?.userId === user.id
                                  ? null
                                  : {
                                      userId: user.id,
                                      // use negative top sentinel via bottom positioning handled in render
                                      top: openUpward ? rect.top - 6 : rect.bottom + 6,
                                      right: window.innerWidth - rect.right,
                                      upward: openUpward,
                                    },
                              );
                            }}
                            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                          >
                            <MoreVertical className="size-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={4} className="px-4 py-2">
                    <EmptyState
                      icon={Users}
                      title="Tidak ada pengguna"
                      description="Tidak ada pengguna yang cocok dengan filter saat ini."
                      className="border-0 bg-transparent"
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {data && data.meta.total > 0 ? (
          <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <p>
              Menampilkan {(data.meta.page - 1) * data.meta.limit + 1}–
              {Math.min(data.meta.page * data.meta.limit, data.meta.total)} dari {data.meta.total}{' '}
              pengguna
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1 || usersQuery.isFetching}
                onClick={() => setPage(Math.max(1, page - 1))}
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
                Sebelumnya
              </Button>
              <span className="px-2 text-xs">
                {data.meta.page} / {Math.max(1, data.meta.totalPages)}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= data.meta.totalPages || usersQuery.isFetching}
                onClick={() => setPage(page + 1)}
              >
                Berikutnya
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      {openMenu && data
        ? (() => {
            const menuUser = data.items.find((u) => u.id === openMenu.userId);
            if (!menuUser) return null;
            const canRevokeMenuUser = Boolean(
              menuUser.isSuperAdmin &&
              currentUser?.isEnvSuperAdmin &&
              menuUser.id !== currentUser.id,
            );
            if (menuUser.isSuperAdmin && !canRevokeMenuUser) return null;

            const menuItems: Array<{
              label: string;
              onClick: () => void;
              tone?: 'default' | 'danger' | 'success' | 'warning';
            }> = [];

            if (menuUser.isSuperAdmin) {
              menuItems.push({
                label: 'Cabut akses admin',
                tone: 'danger',
                onClick: () => {
                  revokeAdminMutation.reset();
                  setRevokeAdminTarget(menuUser);
                },
              });
            } else {
              if (menuUser.status === 'pending' || menuUser.status === 'rejected') {
                menuItems.push({
                  label: 'Approve',
                  tone: 'success',
                  onClick: () => openDialog(menuUser, 'approve'),
                });
              }
              if (menuUser.status === 'pending') {
                menuItems.push({
                  label: 'Reject',
                  tone: 'danger',
                  onClick: () => openDialog(menuUser, 'reject'),
                });
              }
              if (menuUser.status === 'approved') {
                menuItems.push({
                  label: menuUser.canCreateOrganization
                    ? 'Atur izin & kuota'
                    : 'Beri izin organisasi',
                  onClick: () => {
                    permissionMutation.reset();
                    setPermissionDialog({
                      user: menuUser,
                      canCreateOrganization: true,
                      maxOrganizations: menuUser.maxOrganizations ?? 1,
                      maxActiveEvents: menuUser.maxActiveEvents ?? 5,
                      maxOrgUnlimited:
                        menuUser.canCreateOrganization && menuUser.maxOrganizations === null,
                      maxEventsUnlimited:
                        menuUser.canCreateOrganization && menuUser.maxActiveEvents === null,
                    });
                  },
                });
              }
              if (menuUser.canCreateOrganization) {
                menuItems.push({
                  label: 'Detail izin',
                  onClick: () => {
                    permissionMutation.reset();
                    setDetailUserId(menuUser.id);
                  },
                });
              }
              if (menuUser.status === 'approved') {
                menuItems.push({
                  label: 'Beri akses admin',
                  tone: 'success',
                  onClick: () => {
                    grantAdminMutation.reset();
                    setAdminAccessTarget(menuUser);
                  },
                });
              }
              if (menuUser.status === 'approved') {
                menuItems.push({
                  label: 'Suspend',
                  tone: 'warning',
                  onClick: () => openDialog(menuUser, 'suspend'),
                });
              }
              if (menuUser.status === 'suspended') {
                menuItems.push({
                  label: 'Reactivate',
                  tone: 'success',
                  onClick: () => openDialog(menuUser, 'reactivate'),
                });
              }
            }

            if (menuItems.length === 0) return null;

            const toneClass: Record<string, string> = {
              default: 'text-slate-700 hover:bg-slate-50',
              danger: 'text-rose-600 hover:bg-rose-50',
              success: 'text-emerald-600 hover:bg-emerald-50',
              warning: 'text-amber-700 hover:bg-amber-50',
            };

            return (
              <div
                ref={menuRef}
                role="menu"
                aria-label={`Aksi pengguna ${menuUser.name}`}
                className="fixed z-50 min-w-52 overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
                style={
                  openMenu.upward
                    ? {
                        bottom: window.innerHeight - openMenu.top,
                        right: openMenu.right,
                        maxHeight: Math.max(160, openMenu.top - 12),
                      }
                    : {
                        top: openMenu.top,
                        right: openMenu.right,
                        maxHeight: Math.max(160, window.innerHeight - openMenu.top - 12),
                      }
                }
              >
                <div className="border-b border-slate-100 px-3 py-2">
                  <p className="truncate text-xs font-medium text-slate-900">{menuUser.name}</p>
                  <p className="truncate text-[11px] text-slate-500">
                    {statusLabels[menuUser.status]}
                  </p>
                </div>
                {menuItems.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenu(null);
                      item.onClick();
                    }}
                    className={`flex w-full cursor-pointer items-center px-3 py-2 text-left text-sm ${toneClass[item.tone ?? 'default']}`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            );
          })()
        : null}

      {dialog ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="moderation-title"
        >
          <Card className="max-h-[90vh] w-full max-w-md overflow-y-auto p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 id="moderation-title" className="text-lg font-semibold text-slate-900">
                  {actionLabels[dialog.action]}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {dialog.user.name} · {dialog.user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDialog(null)}
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-4">
              {requiresReason(dialog.action) ? (
                <label className="block">
                  <span className="text-sm font-medium text-slate-700">Alasan</span>
                  <textarea
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    rows={4}
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                    placeholder="Jelaskan alasan keputusan ini..."
                  />
                  <span className="mt-1 block text-xs text-slate-500">
                    Alasan akan dicatat di audit log.
                  </span>
                </label>
              ) : (
                <p className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">
                  {dialog.action === 'approve'
                    ? 'Akun akan disetujui dan dapat langsung mengakses fitur penyelenggara.'
                    : 'Akun akan diaktifkan kembali dan dapat login untuk mengelola event.'}
                </p>
              )}
            </div>

            {errorMessage ? (
              <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                {errorMessage}
              </p>
            ) : null}

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setDialog(null)}>
                Batal
              </Button>
              <Button
                variant={
                  dialog.action === 'reject' || dialog.action === 'suspend' ? 'danger' : 'primary'
                }
                disabled={
                  moderationMutation.isPending ||
                  (requiresReason(dialog.action) && reason.trim().length < 3)
                }
                onClick={submitModeration}
              >
                {moderationMutation.isPending ? 'Memproses...' : actionConfirmLabels[dialog.action]}
              </Button>
            </div>
          </Card>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(adminAccessTarget)}
        title="Berikan akses admin?"
        description={
          adminAccessTarget ? (
            <>
              <strong className="font-medium text-slate-700">{adminAccessTarget.name}</strong> (
              {adminAccessTarget.email}) akan mendapatkan akses penuh Admin Platform sebagai Super
              Admin, termasuk moderasi pengguna, monitoring organisasi/event, laporan, audit log,
              dan pengaturan platform.
            </>
          ) : undefined
        }
        confirmLabel="Beri akses admin"
        busy={grantAdminMutation.isPending}
        error={
          grantAdminMutation.error instanceof ApiError
            ? grantAdminMutation.error.message
            : grantAdminMutation.error
              ? 'Gagal memberikan akses admin.'
              : null
        }
        onClose={() => {
          if (!grantAdminMutation.isPending) {
            setAdminAccessTarget(null);
          }
        }}
        onConfirm={() => {
          if (adminAccessTarget) {
            grantAdminMutation.mutate(adminAccessTarget);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(revokeAdminTarget)}
        title="Cabut akses admin?"
        description={
          revokeAdminTarget ? (
            <>
              <strong className="font-medium text-slate-700">{revokeAdminTarget.name}</strong> (
              {revokeAdminTarget.email}) akan diturunkan menjadi user biasa dan kehilangan seluruh
              akses Admin Platform.
            </>
          ) : undefined
        }
        confirmLabel="Cabut akses admin"
        variant="danger"
        busy={revokeAdminMutation.isPending}
        error={
          revokeAdminMutation.error instanceof ApiError
            ? revokeAdminMutation.error.message
            : revokeAdminMutation.error
              ? 'Gagal mencabut akses admin.'
              : null
        }
        onClose={() => {
          if (!revokeAdminMutation.isPending) {
            setRevokeAdminTarget(null);
          }
        }}
        onConfirm={() => {
          if (revokeAdminTarget) {
            revokeAdminMutation.mutate(revokeAdminTarget);
          }
        }}
      />

      {permissionDialog ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="org-perm-title"
        >
          <Card className="max-h-[90vh] w-full max-w-lg overflow-y-auto p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 id="org-perm-title" className="text-lg font-semibold text-slate-900">
                  Izin & kuota organisasi
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {permissionDialog.user.name} · {permissionDialog.user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPermissionDialog(null)}
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3">
                <input
                  type="checkbox"
                  checked={permissionDialog.canCreateOrganization}
                  onChange={(e) =>
                    setPermissionDialog({
                      ...permissionDialog,
                      canCreateOrganization: e.target.checked,
                    })
                  }
                  className="mt-1"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-900">
                    Izinkan membuat organisasi
                  </span>
                  <span className="block text-xs text-slate-500">
                    Pengguna dapat membuat organisasi dan menjadi owner.
                  </span>
                </span>
              </label>

              <div
                className={
                  permissionDialog.canCreateOrganization ? 'space-y-4' : 'space-y-4 opacity-50'
                }
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <label className="text-sm font-medium text-slate-700">
                      Maks. jumlah organisasi
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        disabled={!permissionDialog.canCreateOrganization}
                        checked={permissionDialog.maxOrgUnlimited}
                        onChange={(e) =>
                          setPermissionDialog({
                            ...permissionDialog,
                            maxOrgUnlimited: e.target.checked,
                            maxOrganizations: e.target.checked
                              ? null
                              : (permissionDialog.maxOrganizations ?? 1),
                          })
                        }
                      />
                      Unlimited
                    </label>
                  </div>
                  <input
                    type="number"
                    min={1}
                    disabled={
                      !permissionDialog.canCreateOrganization || permissionDialog.maxOrgUnlimited
                    }
                    value={
                      permissionDialog.maxOrgUnlimited
                        ? ''
                        : (permissionDialog.maxOrganizations ?? 1)
                    }
                    onChange={(e) =>
                      setPermissionDialog({
                        ...permissionDialog,
                        maxOrganizations: Math.max(1, Number(e.target.value || 1)),
                      })
                    }
                    placeholder={permissionDialog.maxOrgUnlimited ? 'Unlimited' : '1'}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-50"
                  />
                  <p className="mt-1 text-xs text-slate-500">Default & minimal: 1 organisasi.</p>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-3">
                    <label className="text-sm font-medium text-slate-700">
                      Maks. event aktif (per owner)
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        disabled={!permissionDialog.canCreateOrganization}
                        checked={permissionDialog.maxEventsUnlimited}
                        onChange={(e) =>
                          setPermissionDialog({
                            ...permissionDialog,
                            maxEventsUnlimited: e.target.checked,
                            maxActiveEvents: e.target.checked
                              ? null
                              : (permissionDialog.maxActiveEvents ?? 5),
                          })
                        }
                      />
                      Unlimited
                    </label>
                  </div>
                  <input
                    type="number"
                    min={1}
                    disabled={
                      !permissionDialog.canCreateOrganization || permissionDialog.maxEventsUnlimited
                    }
                    value={
                      permissionDialog.maxEventsUnlimited
                        ? ''
                        : (permissionDialog.maxActiveEvents ?? 5)
                    }
                    onChange={(e) =>
                      setPermissionDialog({
                        ...permissionDialog,
                        maxActiveEvents: Math.max(1, Number(e.target.value || 1)),
                      })
                    }
                    placeholder={permissionDialog.maxEventsUnlimited ? 'Unlimited' : '5'}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-50"
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    Default: 5 event aktif. Minimal: 1. Status aktif = draft/published/ongoing.
                  </p>
                </div>
              </div>

              {!permissionDialog.canCreateOrganization ? (
                <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                  Mencabut izin akan mencegah pembuatan organisasi baru. Organisasi yang sudah ada
                  tetap bisa dikelola.
                </p>
              ) : null}

              {permissionError ? (
                <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                  {permissionError}
                </p>
              ) : null}
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setPermissionDialog(null)}>
                Batal
              </Button>
              <Button
                variant={permissionDialog.canCreateOrganization ? 'primary' : 'danger'}
                disabled={permissionMutation.isPending}
                onClick={() =>
                  permissionMutation.mutate({
                    user: permissionDialog.user,
                    canCreateOrganization: permissionDialog.canCreateOrganization,
                    maxOrganizations: permissionDialog.maxOrgUnlimited
                      ? null
                      : Math.max(1, permissionDialog.maxOrganizations ?? 1),
                    maxActiveEvents: permissionDialog.maxEventsUnlimited
                      ? null
                      : Math.max(1, permissionDialog.maxActiveEvents ?? 5),
                  })
                }
              >
                {permissionMutation.isPending ? 'Menyimpan...' : 'Simpan'}
              </Button>
            </div>
          </Card>
        </div>
      ) : null}

      {detailUserId ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-detail-title"
        >
          <Card className="max-h-[90vh] w-full max-w-lg overflow-y-auto p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 id="user-detail-title" className="text-lg font-semibold text-slate-900">
                  Detail izin pengguna
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Informasi kuota pembuatan organisasi & event.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailUserId(null)}
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup"
              >
                <X className="size-4" />
              </button>
            </div>
            {userDetailQuery.isPending ? (
              <p className="mt-4 text-sm text-slate-500">Memuat detail...</p>
            ) : userDetailQuery.isError ? (
              <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                Gagal memuat detail pengguna.
              </p>
            ) : userDetailQuery.data ? (
              <div className="mt-5 space-y-3 text-sm">
                <div className="rounded-xl bg-slate-50 p-4">
                  <p className="font-medium text-slate-900">{userDetailQuery.data.name}</p>
                  <p className="text-slate-500">{userDetailQuery.data.email}</p>
                </div>
                <dl className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-slate-200 p-3">
                    <dt className="text-xs text-slate-500">Izin buat organisasi</dt>
                    <dd className="mt-1 font-medium text-slate-900">
                      {userDetailQuery.data.canCreateOrganization ? 'Aktif' : 'Tidak'}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <dt className="text-xs text-slate-500">Organisasi dimiliki</dt>
                    <dd className="mt-1 font-medium text-slate-900">
                      {userDetailQuery.data.ownedOrganizationsCount}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <dt className="text-xs text-slate-500">Batas organisasi</dt>
                    <dd className="mt-1 font-medium text-slate-900">
                      {userDetailQuery.data.maxOrganizations === null
                        ? 'Unlimited'
                        : userDetailQuery.data.maxOrganizations}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <dt className="text-xs text-slate-500">Batas event aktif</dt>
                    <dd className="mt-1 font-medium text-slate-900">
                      {userDetailQuery.data.maxActiveEvents === null
                        ? 'Unlimited'
                        : userDetailQuery.data.maxActiveEvents}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-3">
                    <dt className="text-xs text-slate-500">Event aktif saat ini</dt>
                    <dd className="mt-1 font-medium text-slate-900">
                      {userDetailQuery.data.ownedActiveEventsCount}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : null}
            <div className="mt-5 flex flex-wrap justify-end">
              <Button variant="secondary" onClick={() => setDetailUserId(null)}>
                Tutup
              </Button>
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
