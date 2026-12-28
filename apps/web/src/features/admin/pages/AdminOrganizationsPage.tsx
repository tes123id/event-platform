import type { AdminOrganizationRow, OrganizationStatus } from '@event-platform/shared';
import { ORGANIZATION_STATUSES } from '@event-platform/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, LoaderCircle, RefreshCw, Search, ShieldOff, ShieldCheck } from 'lucide-react';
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

const statusLabels: Record<OrganizationStatus, string> = {
  active: 'Active',
  suspended: 'Suspended',
  archived: 'Archived',
};

const statusVariants: Record<OrganizationStatus, BadgeVariant> = {
  active: 'success',
  suspended: 'danger',
  archived: 'neutral',
};

export function AdminOrganizationsPage() {
  const toast = useToast();
  const updateFilters = useQueryFilters();
  const [searchParam] = useQueryState('search');
  const [statusParam] = useQueryState('status');
  const [page, setPage] = useQueryNumberState('page');
  const status = ORGANIZATION_STATUSES.includes(statusParam as OrganizationStatus)
    ? (statusParam as OrganizationStatus)
    : '';
  const [searchInput, setSearchInput] = useState(searchParam);
  const [suspendTarget, setSuspendTarget] = useState<AdminOrganizationRow | null>(null);
  const [reactivateTarget, setReactivateTarget] = useState<AdminOrganizationRow | null>(null);
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['admin', 'organizations', { search: searchParam, status, page }],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (searchParam) params.set('search', searchParam);
      if (status) params.set('status', status);
      const response = await apiFetch<{ items: AdminOrganizationRow[] }>(
        `/admin/organizations?${params.toString()}`,
      );
      return {
        items: response.data.items,
        meta: response.meta ?? { page, limit: 20, total: 0, totalPages: 0 },
      };
    },
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'organizations'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
  };

  const suspendMutation = useMutation({
    mutationFn: async (input: { id: string; reason: string }) => {
      await apiFetch(`/admin/organizations/${input.id}/suspend`, {
        method: 'POST',
        body: JSON.stringify({ reason: input.reason }),
      });
    },
    onSuccess: () => {
      setSuspendTarget(null);
      toast.success('Organisasi berhasil disuspend.');
      refresh();
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiFetch(`/admin/organizations/${id}/reactivate`, { method: 'POST' });
    },
    onSuccess: () => {
      setReactivateTarget(null);
      toast.success('Organisasi berhasil diaktifkan kembali.');
      refresh();
    },
  });

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateFilters({ search: searchInput.trim(), page: null });
  }

  const data = query.data;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin Platform"
        title="Organisasi"
        description="Monitoring organisasi, jumlah anggota/event/registrasi, dan moderasi status."
        actions={<Badge variant="brand">Monitoring aktif</Badge>}
      />

      <Card className="p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <form onSubmit={submitSearch} className="flex w-full max-w-md gap-2">
            <label className="relative block flex-1">
              <span className="sr-only">Cari organisasi</span>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Cari nama atau slug organisasi..."
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
              />
            </label>
            <Button type="submit" variant="secondary">
              Cari
            </Button>
          </form>
          <div className="flex items-center gap-2">
            <SearchableSelect
              value={status}
              onChange={(value) => updateFilters({ status: value, page: null })}
              options={[
                { value: '', label: 'Semua status' },
                ...ORGANIZATION_STATUSES.map((value) => ({
                  value,
                  label: statusLabels[value],
                })),
              ]}
              searchPlaceholder="Cari status..."
              ariaLabel="Filter status organisasi"
              className="w-40"
            />
            {status || searchParam ? (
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
            ) : null}
          </div>
        </div>
      </Card>

      {query.isPending ? (
        <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          Memuat organisasi...
        </Card>
      ) : query.isError ? (
        <Card className="p-6">
          <p className="text-sm text-rose-700">Gagal memuat organisasi.</p>
          <Button variant="secondary" className="mt-3" onClick={() => void query.refetch()}>
            <RefreshCw className="size-4" aria-hidden="true" />
            Coba lagi
          </Button>
        </Card>
      ) : data ? (
        <Card className="overflow-hidden">
          {data.items.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="Tidak ada organisasi"
              description="Tidak ada organisasi yang cocok dengan filter."
              className="m-4 border-0 bg-transparent"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Organisasi</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Anggota</th>
                    <th className="px-4 py-3 font-semibold">Event</th>
                    <th className="px-4 py-3 font-semibold">Registrasi</th>
                    <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.items.map((organization) => (
                    <tr key={organization.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{organization.name}</p>
                        <p className="text-xs text-slate-500">
                          {organization.slug} · {organization.contactEmail || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={statusVariants[organization.status]}>
                          {statusLabels[organization.status]}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{organization.memberCount}</td>
                      <td className="px-4 py-3 text-slate-700">{organization.eventCount}</td>
                      <td className="px-4 py-3 text-slate-700">{organization.registrationCount}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          {organization.status === 'active' ? (
                            <button
                              type="button"
                              onClick={() => setSuspendTarget(organization)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700"
                            >
                              <ShieldOff className="size-3.5" aria-hidden="true" />
                              Suspend
                            </button>
                          ) : null}
                          {organization.status === 'suspended' ? (
                            <button
                              type="button"
                              onClick={() => setReactivateTarget(organization)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-700"
                            >
                              <ShieldCheck className="size-3.5" aria-hidden="true" />
                              Reactivate
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
            <p>
              Halaman {data.meta.page} dari {Math.max(1, data.meta.totalPages)} · {data.meta.total}{' '}
              organisasi
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                Sebelumnya
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= data.meta.totalPages}
                onClick={() => setPage(page + 1)}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      <ConfirmDialog
        open={Boolean(suspendTarget)}
        title="Suspend organisasi?"
        description={
          suspendTarget
            ? `${suspendTarget.name} akan dibatasi. Anggota tidak dapat melakukan perubahan sampai organisasi diaktifkan kembali.`
            : undefined
        }
        confirmLabel="Suspend"
        variant="danger"
        busy={suspendMutation.isPending}
        error={suspendMutation.error instanceof ApiError ? suspendMutation.error.message : null}
        reason={{
          label: 'Alasan suspend',
          placeholder: 'Jelaskan alasan (minimal 3 karakter)...',
          required: true,
          minLength: 3,
        }}
        onClose={() => setSuspendTarget(null)}
        onConfirm={(reason) => {
          if (suspendTarget && reason) {
            suspendMutation.mutate({ id: suspendTarget.id, reason });
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(reactivateTarget)}
        title="Aktifkan organisasi?"
        description={
          reactivateTarget
            ? `${reactivateTarget.name} akan diaktifkan kembali dan dapat melakukan perubahan.`
            : undefined
        }
        confirmLabel="Reactivate"
        busy={reactivateMutation.isPending}
        error={
          reactivateMutation.error instanceof ApiError ? reactivateMutation.error.message : null
        }
        onClose={() => setReactivateTarget(null)}
        onConfirm={() => {
          if (reactivateTarget) {
            reactivateMutation.mutate(reactivateTarget.id);
          }
        }}
      />
    </div>
  );
}
