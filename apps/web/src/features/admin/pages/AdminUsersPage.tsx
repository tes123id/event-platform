import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AuthUser, UserStatus } from '@event-platform/shared';
import { USER_STATUSES } from '@event-platform/shared';
import {
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  Search,
  ShieldAlert,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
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

export function AdminUsersPage() {
  const toast = useToast();
  const updateFilters = useQueryFilters();
  const [statusParam] = useQueryState('status');
  const [searchParam] = useQueryState('search');
  const [page, setPage] = useQueryNumberState('page');
  const statusFilter = USER_STATUSES.includes(statusParam as UserStatus)
    ? (statusParam as UserStatus)
    : '';
  const [searchInput, setSearchInput] = useState(searchParam);
  const [dialog, setDialog] = useState<{ user: AuthUser; action: ModerationAction } | null>(null);
  const [permissionDialog, setPermissionDialog] = useState<{
    user: AuthUser;
    canCreateOrganization: boolean;
  } | null>(null);
  const [reason, setReason] = useState('');
  const queryClient = useQueryClient();

  const usersQuery = useQuery({
    queryKey: ['admin', 'users', { status: statusFilter, search: searchParam, page }],
    queryFn: async (): Promise<AdminUserListData> => {
      const params = new URLSearchParams({
        page: String(page),
        limit: '20',
      });

      if (statusFilter) {
        params.set('status', statusFilter);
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
    }): Promise<AuthUser> => {
      const response = await apiFetch<{ user: AuthUser }>(
        `/admin/users/${input.user.id}/organization-permission`,
        {
          method: 'POST',
          body: JSON.stringify({ canCreateOrganization: input.canCreateOrganization }),
        },
      );

      return response.data.user;
    },
    onSuccess: (_user, input) => {
      toast.success(
        input.canCreateOrganization
          ? 'Izin membuat organisasi diberikan.'
          : 'Izin membuat organisasi dicabut.',
      );
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      setPermissionDialog(null);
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

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin Platform"
        title="Moderasi Pengguna"
        description="Moderasi akun penyelenggara: approve, reject, suspend, reactivate, dan atur izin pembuatan organisasi."
        actions={<Badge variant="brand">Moderasi aktif</Badge>}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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

          <div className="flex items-center gap-2">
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
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                updateFilters({ status: null, search: null, page: null });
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
                      <div className="flex flex-wrap justify-end gap-2">
                        {user.isSuperAdmin ? (
                          <span className="text-xs font-medium text-slate-400">Protected</span>
                        ) : null}
                        {!user.isSuperAdmin &&
                        (user.status === 'pending' || user.status === 'rejected') ? (
                          <button
                            type="button"
                            onClick={() => openDialog(user, 'approve')}
                            className="text-xs font-semibold text-emerald-600 hover:text-emerald-700"
                          >
                            Approve
                          </button>
                        ) : null}
                        {!user.isSuperAdmin && user.status === 'pending' ? (
                          <button
                            type="button"
                            onClick={() => openDialog(user, 'reject')}
                            className="text-xs font-semibold text-rose-600 hover:text-rose-700"
                          >
                            Reject
                          </button>
                        ) : null}
                        {!user.isSuperAdmin && user.status === 'approved' ? (
                          <button
                            type="button"
                            onClick={() => {
                              permissionMutation.reset();
                              setPermissionDialog({
                                user,
                                canCreateOrganization: !user.canCreateOrganization,
                              });
                            }}
                            className={`text-xs font-semibold ${
                              user.canCreateOrganization
                                ? 'text-rose-600 hover:text-rose-700'
                                : 'text-brand-600 hover:text-brand-700'
                            }`}
                          >
                            {user.canCreateOrganization
                              ? 'Cabut izin organisasi'
                              : 'Beri izin organisasi'}
                          </button>
                        ) : null}
                        {!user.isSuperAdmin && user.status === 'approved' ? (
                          <button
                            type="button"
                            onClick={() => openDialog(user, 'suspend')}
                            className="text-xs font-semibold text-amber-600 hover:text-amber-700"
                          >
                            Suspend
                          </button>
                        ) : null}
                        {!user.isSuperAdmin && user.status === 'suspended' ? (
                          <button
                            type="button"
                            onClick={() => openDialog(user, 'reactivate')}
                            className="text-xs font-semibold text-brand-600 hover:text-brand-700"
                          >
                            Reactivate
                          </button>
                        ) : null}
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
            <div className="flex items-center gap-2">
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

      {dialog ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="moderation-title"
        >
          <Card className="w-full max-w-md p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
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
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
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

            <div className="mt-5 flex justify-end gap-2">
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
        open={Boolean(permissionDialog)}
        title={
          permissionDialog?.canCreateOrganization
            ? 'Beri izin membuat organisasi?'
            : 'Cabut izin membuat organisasi?'
        }
        description={
          permissionDialog ? (
            <>
              <strong>{permissionDialog.user.name}</strong> · {permissionDialog.user.email}
              <span className="mt-2 block">
                {permissionDialog.canCreateOrganization
                  ? 'Pengguna ini akan dapat membuat organisasi baru dan menjadi owner organisasi tersebut.'
                  : 'Pengguna ini tidak akan dapat membuat organisasi baru. Organisasi yang sudah ada tetap dapat dikelola.'}
              </span>
            </>
          ) : null
        }
        confirmLabel={permissionDialog?.canCreateOrganization ? 'Beri izin' : 'Cabut izin'}
        variant={permissionDialog?.canCreateOrganization ? 'primary' : 'danger'}
        busy={permissionMutation.isPending}
        error={permissionError}
        onClose={() => setPermissionDialog(null)}
        onConfirm={() => {
          if (permissionDialog) {
            permissionMutation.mutate(permissionDialog);
          }
        }}
      />
    </div>
  );
}
