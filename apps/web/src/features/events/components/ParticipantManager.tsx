import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EventDetail, RegistrationRow, RegistrationStatus } from '@event-platform/shared';
import { PERMISSION_KEYS, REGISTRATION_STATUSES } from '@event-platform/shared';
import {
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  QrCode,
  Search,
  Upload,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { apiFetch, ApiError } from '../../../lib/api';
import { registrationStatusVariant } from '../event-utils';
import { ImportPanel } from './ImportPanel';
import { ParticipantForm } from './ParticipantForm';
import { RegistrationDetailDialog } from './RegistrationDetailDialog';

interface ParticipantManagerProps {
  event: EventDetail;
}

const statusLabel: Record<RegistrationStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  waitlisted: 'Waitlisted',
};

export function ParticipantManager({ event }: ParticipantManagerProps) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<RegistrationStatus | ''>('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [selectedRegistrationId, setSelectedRegistrationId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canApprove = event.permissions.includes(PERMISSION_KEYS.REGISTRATION_APPROVE);
  const canReissue = event.permissions.includes(PERMISSION_KEYS.QR_REISSUE);
  const writable = ['draft', 'published', 'ongoing'].includes(event.status);

  const registrationsQuery = useQuery({
    queryKey: ['event', event.id, 'registrations', { statusFilter, search, page }],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (statusFilter) params.set('status', statusFilter);
      if (search) params.set('search', search);

      const response = await apiFetch<{ items: RegistrationRow[] }>(
        `/events/${event.id}/participants?${params.toString()}`,
      );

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

  const refresh = () => {
    void queryClient.invalidateQueries({
      queryKey: ['event', event.id, 'registrations'],
    });
  };

  const approveMutation = useMutation({
    mutationFn: async (registrationId: string) => {
      await apiFetch(`/events/${event.id}/registrations/${registrationId}/approve`, {
        method: 'POST',
      });
    },
    onSuccess: refresh,
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal menyetujui registrasi.',
      );
    },
  });

  const rejectMutation = useMutation({
    mutationFn: async (input: { registrationId: string; reason: string }) => {
      await apiFetch(`/events/${event.id}/registrations/${input.registrationId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: input.reason }),
      });
    },
    onSuccess: refresh,
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal menolak registrasi.',
      );
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (input: { registrationId: string; reason: string }) => {
      await apiFetch(`/events/${event.id}/registrations/${input.registrationId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: input.reason }),
      });
    },
    onSuccess: refresh,
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal membatalkan registrasi.',
      );
    },
  });

  const reissueMutation = useMutation({
    mutationFn: async (registrationId: string) => {
      await apiFetch(`/events/${event.id}/registrations/${registrationId}/qr/reissue`, {
        method: 'POST',
      });
    },
    onSuccess: () => {
      refresh();
      setError(null);
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal menerbitkan ulang QR.',
      );
    },
  });

  function submitSearch(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    setSearch(searchInput.trim());
    setPage(1);
  }

  function promptReason(message: string): string | null {
    const reason = window.prompt(message);
    if (!reason || reason.trim().length < 3) {
      return null;
    }
    return reason.trim();
  }

  const registrations = registrationsQuery.data?.items ?? [];
  const meta = registrationsQuery.data?.meta;
  const busy =
    approveMutation.isPending ||
    rejectMutation.isPending ||
    cancelMutation.isPending ||
    reissueMutation.isPending;

  return (
    <div className="space-y-5">
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Peserta dan registrasi</h2>
            <p className="mt-1 text-sm text-slate-500">
              Tambah peserta manual, import CSV/XLSX, kelola status, dan terbitkan QR tiket.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {writable ? (
              <>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setShowImport((open) => !open);
                    setShowAdd(false);
                  }}
                >
                  <Upload className="size-4" aria-hidden="true" />
                  Import
                </Button>
                <Button
                  onClick={() => {
                    setShowAdd((open) => !open);
                    setShowImport(false);
                  }}
                >
                  <UserPlus className="size-4" aria-hidden="true" />
                  Tambah Peserta
                </Button>
              </>
            ) : null}
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <form onSubmit={submitSearch} className="flex w-full max-w-md gap-2">
            <label className="relative block flex-1">
              <span className="sr-only">Cari peserta</span>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Cari nama, email, atau nomor registrasi..."
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
              />
            </label>
            <button type="submit" className={buttonClasses({ variant: 'secondary', size: 'md' })}>
              Cari
            </button>
          </form>

          <select
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as RegistrationStatus | '');
              setPage(1);
            }}
            className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 outline-none"
            aria-label="Filter status registrasi"
          >
            <option value="">Semua status</option>
            {REGISTRATION_STATUSES.map((status) => (
              <option key={status} value={status}>
                {statusLabel[status]}
              </option>
            ))}
          </select>
        </div>

        {error ? (
          <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        ) : null}
      </Card>

      {showAdd ? (
        <ParticipantForm
          eventId={event.id}
          onSuccess={() => {
            setShowAdd(false);
            refresh();
          }}
          onCancel={() => setShowAdd(false)}
        />
      ) : null}

      {showImport ? (
        <ImportPanel
          eventId={event.id}
          onCommitted={refresh}
          onClose={() => setShowImport(false)}
        />
      ) : null}

      <Card className="overflow-hidden">
        {registrationsQuery.isPending ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
            <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
            Memuat peserta...
          </div>
        ) : registrationsQuery.isError ? (
          <div className="p-6">
            <p className="text-sm text-rose-700">Gagal memuat peserta.</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => void registrationsQuery.refetch()}
            >
              Coba lagi
            </Button>
          </div>
        ) : registrations.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Belum ada peserta"
            description="Tambahkan peserta manual atau import daftar peserta dari CSV/XLSX."
            className="m-4 border-0 bg-transparent"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-[0.12em] text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Peserta</th>
                  <th className="px-4 py-3 font-medium">Registrasi</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Sumber</th>
                  <th className="px-4 py-3 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {registrations.map((registration) => {
                  const pending = registration.status === 'pending';
                  const active =
                    registration.status === 'pending' || registration.status === 'confirmed';

                  return (
                    <tr key={registration.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{registration.participantName}</p>
                        <p className="text-xs text-slate-500">
                          {registration.participantEmail || registration.participantPhone || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs text-slate-700">
                          {registration.registrationNumber}
                        </p>
                        {registration.qrActive ? (
                          <Badge variant="info" className="mt-1">
                            <QrCode className="size-3" aria-hidden="true" />
                            QR aktif
                          </Badge>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={registrationStatusVariant(registration.status)}>
                          {statusLabel[registration.status]}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">{registration.source}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedRegistrationId(registration.id)}
                            className="text-xs font-semibold text-brand-600 hover:text-brand-700"
                          >
                            Detail
                          </button>
                          {canApprove && pending ? (
                            <>
                              <button
                                type="button"
                                disabled={busy || !writable}
                                onClick={() => approveMutation.mutate(registration.id)}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-700 disabled:opacity-50"
                              >
                                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busy || !writable}
                                onClick={() => {
                                  const reason = promptReason('Alasan menolak registrasi:');
                                  if (reason) {
                                    rejectMutation.mutate({
                                      registrationId: registration.id,
                                      reason,
                                    });
                                  }
                                }}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 disabled:opacity-50"
                              >
                                <XCircle className="size-3.5" aria-hidden="true" />
                                Reject
                              </button>
                            </>
                          ) : null}
                          {active ? (
                            <button
                              type="button"
                              disabled={busy || !writable}
                              onClick={() => {
                                const reason = promptReason('Alasan membatalkan registrasi:');
                                if (reason) {
                                  cancelMutation.mutate({
                                    registrationId: registration.id,
                                    reason,
                                  });
                                }
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-700 disabled:opacity-50"
                            >
                              <Ban className="size-3.5" aria-hidden="true" />
                              Cancel
                            </button>
                          ) : null}
                          {canReissue && registration.status === 'confirmed' ? (
                            <button
                              type="button"
                              disabled={busy || !writable}
                              onClick={() => {
                                if (window.confirm('Terbitkan ulang QR? QR lama akan dicabut.')) {
                                  reissueMutation.mutate(registration.id);
                                }
                              }}
                              className="text-xs font-semibold text-amber-600 hover:text-amber-700 disabled:opacity-50"
                            >
                              Reissue QR
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {meta && meta.total > 0 ? (
          <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <p>
              Menampilkan {(meta.page - 1) * meta.limit + 1}–
              {Math.min(meta.page * meta.limit, meta.total)} dari {meta.total} peserta
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1 || registrationsQuery.isFetching}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
                Sebelumnya
              </Button>
              <span className="px-2 text-xs">
                {meta.page} / {Math.max(1, meta.totalPages)}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= meta.totalPages || registrationsQuery.isFetching}
                onClick={() => setPage((current) => current + 1)}
              >
                Berikutnya
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      {selectedRegistrationId ? (
        <RegistrationDetailDialog
          eventId={event.id}
          registrationId={selectedRegistrationId}
          onClose={() => setSelectedRegistrationId(null)}
        />
      ) : null}
    </div>
  );
}
