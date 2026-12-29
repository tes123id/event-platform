import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  BulkRegistrationResult,
  EventDetail,
  RegistrationRow,
  RegistrationStatus,
} from '@event-platform/shared';
import { PERMISSION_KEYS, REGISTRATION_STATUSES } from '@event-platform/shared';
import {
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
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
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';
import { useQueryFilters, useQueryNumberState, useQueryState } from '../../../lib/use-query-state';
import { registrationStatusVariant } from '../event-utils';
import { BatchDownloadDialog } from './BatchDownloadDialog';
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

function bulkResultMessage(
  action: 'disetujui' | 'ditolak',
  result: BulkRegistrationResult,
): string {
  const parts = [`${result.updated} registrasi ${action}`];
  if (result.skipped > 0) {
    parts.push(`${result.skipped} dilewati`);
  }
  if (result.failed > 0) {
    parts.push(`${result.failed} gagal`);
  }
  return `${parts.join(', ')}.`;
}

export function ParticipantManager({ event }: ParticipantManagerProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const updateFilters = useQueryFilters();
  const [statusParam] = useQueryState('status');
  const [searchParam] = useQueryState('search');
  const [page, setPage] = useQueryNumberState('page');
  const statusFilter = REGISTRATION_STATUSES.includes(statusParam as RegistrationStatus)
    ? (statusParam as RegistrationStatus)
    : '';
  const [searchInput, setSearchInput] = useState(searchParam);
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [selectedRegistrationId, setSelectedRegistrationId] = useState<string | null>(null);
  const [reasonAction, setReasonAction] = useState<{
    registration: RegistrationRow;
    action: 'reject' | 'cancel';
  } | null>(null);
  const [reissueTarget, setReissueTarget] = useState<RegistrationRow | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canApprove = event.permissions.includes(PERMISSION_KEYS.REGISTRATION_APPROVE);
  const canReissue = event.permissions.includes(PERMISSION_KEYS.QR_REISSUE);
  const canBatchDownload =
    event.permissions.includes(PERMISSION_KEYS.REGISTRATION_MANAGE) ||
    event.permissions.includes(PERMISSION_KEYS.INVITATION_CARD_MANAGE);
  const writable = ['draft', 'published', 'ongoing'].includes(event.status);

  const registrationsQuery = useQuery({
    queryKey: ['event', event.id, 'registrations', { statusFilter, searchParam, page }],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (statusFilter) params.set('status', statusFilter);
      if (searchParam) params.set('search', searchParam);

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

  function resetSelection() {
    setSelectedIds([]);
    setBulkAction(null);
  }

  const approveMutation = useMutation({
    mutationFn: async (registrationId: string) => {
      await apiFetch(`/events/${event.id}/registrations/${registrationId}/approve`, {
        method: 'POST',
      });
    },
    onSuccess: (_data, registrationId) => {
      toast.success('Registrasi berhasil disetujui.');
      setSelectedIds((current) => current.filter((id) => id !== registrationId));
      refresh();
    },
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
    onSuccess: (_data, input) => {
      toast.success('Registrasi berhasil ditolak.');
      setReasonAction(null);
      setSelectedIds((current) => current.filter((id) => id !== input.registrationId));
      refresh();
    },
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
    onSuccess: (_data, input) => {
      toast.success('Registrasi berhasil dibatalkan.');
      setReasonAction(null);
      setSelectedIds((current) => current.filter((id) => id !== input.registrationId));
      refresh();
    },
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
      toast.success('QR berhasil diterbitkan ulang.');
      refresh();
      setReissueTarget(null);
      setError(null);
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal menerbitkan ulang QR.',
      );
    },
  });

  const bulkApproveMutation = useMutation({
    mutationFn: async (registrationIds: string[]): Promise<BulkRegistrationResult> => {
      const response = await apiFetch<{ result: BulkRegistrationResult }>(
        `/events/${event.id}/registrations/bulk-approve`,
        {
          method: 'POST',
          body: JSON.stringify({ registrationIds }),
        },
      );
      return response.data.result;
    },
    onSuccess: (result) => {
      setBulkAction(null);
      setSelectedIds([]);
      toast.success(bulkResultMessage('disetujui', result));
      setError(null);
      refresh();
    },
  });

  const bulkRejectMutation = useMutation({
    mutationFn: async (input: {
      registrationIds: string[];
      reason: string;
    }): Promise<BulkRegistrationResult> => {
      const response = await apiFetch<{ result: BulkRegistrationResult }>(
        `/events/${event.id}/registrations/bulk-reject`,
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
      );
      return response.data.result;
    },
    onSuccess: (result) => {
      setBulkAction(null);
      setSelectedIds([]);
      toast.success(bulkResultMessage('ditolak', result));
      setError(null);
      refresh();
    },
  });

  function submitSearch(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    resetSelection();
    updateFilters({ search: searchInput.trim(), page: null });
  }

  const registrations = registrationsQuery.data?.items ?? [];
  const meta = registrationsQuery.data?.meta;
  const selectableRegistrations = registrations.filter(
    (registration) => registration.status === 'pending',
  );
  const selectedSet = new Set(selectedIds);
  const allSelectableSelected =
    selectableRegistrations.length > 0 &&
    selectableRegistrations.every((registration) => selectedSet.has(registration.id));
  const busy =
    approveMutation.isPending ||
    rejectMutation.isPending ||
    cancelMutation.isPending ||
    reissueMutation.isPending ||
    bulkApproveMutation.isPending ||
    bulkRejectMutation.isPending;
  const bulkError =
    bulkAction === 'reject'
      ? bulkRejectMutation.error instanceof ApiError
        ? bulkRejectMutation.error.message
        : null
      : bulkApproveMutation.error instanceof ApiError
        ? bulkApproveMutation.error.message
        : null;

  function toggleRegistration(registrationId: string) {
    setSelectedIds((current) =>
      current.includes(registrationId)
        ? current.filter((id) => id !== registrationId)
        : [...current, registrationId],
    );
  }

  function toggleSelectAll() {
    setSelectedIds(
      allSelectableSelected ? [] : selectableRegistrations.map((registration) => registration.id),
    );
  }

  return (
    <div className="space-y-5">
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Peserta dan registrasi</h2>
            <p className="mt-1 text-sm text-slate-500">
              Tambah peserta manual, import CSV/XLSX, kelola status, serta unduh tiket, QR, dan
              kartu undangan peserta secara massal.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canBatchDownload ? (
              <Button variant="secondary" onClick={() => setBatchOpen(true)}>
                <Download className="size-4" aria-hidden="true" />
                Unduh massal
              </Button>
            ) : null}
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

          <div className="flex flex-wrap items-center gap-2">
            <SearchableSelect
              value={statusFilter}
              onChange={(value) => {
                resetSelection();
                updateFilters({ status: value, page: null });
              }}
              options={[
                { value: '', label: 'Semua status' },
                ...REGISTRATION_STATUSES.map((status) => ({
                  value: status,
                  label: statusLabel[status],
                })),
              ]}
              searchPlaceholder="Cari status..."
              ariaLabel="Filter status registrasi"
              className="w-44"
            />
            {statusFilter || searchParam ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  resetSelection();
                  updateFilters({ status: null, search: null, page: null });
                  setSearchInput('');
                }}
              >
                Reset
              </Button>
            ) : null}
          </div>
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
        {canApprove && selectedIds.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-brand-50/50 px-4 py-3">
            <p className="text-sm font-medium text-slate-700">
              {selectedIds.length} registrasi dipilih
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={!writable || busy}
                onClick={() => {
                  bulkApproveMutation.reset();
                  bulkRejectMutation.reset();
                  setBulkAction('approve');
                }}
              >
                <CheckCircle2 className="size-4" aria-hidden="true" />
                Approve terpilih
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={!writable || busy}
                onClick={() => {
                  bulkApproveMutation.reset();
                  bulkRejectMutation.reset();
                  setBulkAction('reject');
                }}
              >
                <XCircle className="size-4" aria-hidden="true" />
                Reject terpilih
              </Button>
            </div>
          </div>
        ) : null}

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
                  {canApprove ? (
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        checked={allSelectableSelected}
                        onChange={toggleSelectAll}
                        disabled={!writable || busy || selectableRegistrations.length === 0}
                        aria-label="Pilih semua registrasi pending di halaman ini"
                        className="size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 disabled:opacity-50"
                      />
                    </th>
                  ) : null}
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
                      {canApprove ? (
                        <td className="px-4 py-3">
                          {pending ? (
                            <input
                              type="checkbox"
                              checked={selectedSet.has(registration.id)}
                              onChange={() => toggleRegistration(registration.id)}
                              disabled={!writable || busy}
                              aria-label={`Pilih ${registration.participantName}`}
                              className="size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 disabled:opacity-50"
                            />
                          ) : null}
                        </td>
                      ) : null}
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
                            className="inline-flex cursor-pointer items-center rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Detail
                          </button>
                          {canApprove && pending ? (
                            <>
                              <button
                                type="button"
                                disabled={busy || !writable}
                                onClick={() => approveMutation.mutate(registration.id)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={busy || !writable}
                                onClick={() => setReasonAction({ registration, action: 'reject' })}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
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
                              onClick={() => setReasonAction({ registration, action: 'cancel' })}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Ban className="size-3.5" aria-hidden="true" />
                              Cancel
                            </button>
                          ) : null}
                          {canReissue && registration.status === 'confirmed' ? (
                            <button
                              type="button"
                              disabled={busy || !writable}
                              onClick={() => setReissueTarget(registration)}
                              className="inline-flex cursor-pointer items-center rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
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
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1 || registrationsQuery.isFetching}
                onClick={() => {
                  resetSelection();
                  setPage(Math.max(1, page - 1));
                }}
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
                onClick={() => {
                  resetSelection();
                  setPage(page + 1);
                }}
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
          event={event}
          eventId={event.id}
          registrationId={selectedRegistrationId}
          onClose={() => setSelectedRegistrationId(null)}
        />
      ) : null}

      {batchOpen ? <BatchDownloadDialog event={event} onClose={() => setBatchOpen(false)} /> : null}

      <ConfirmDialog
        open={bulkAction !== null}
        title={
          bulkAction === 'approve'
            ? `Approve ${selectedIds.length} registrasi?`
            : `Reject ${selectedIds.length} registrasi?`
        }
        description={
          bulkAction === 'approve'
            ? 'Registrasi pending yang dipilih akan dikonfirmasi dan tiket diterbitkan. Peserta menerima email jika alamat email tersedia.'
            : 'Registrasi pending yang dipilih akan ditolak dengan alasan yang sama. Peserta menerima email jika alamat email tersedia.'
        }
        confirmLabel={bulkAction === 'approve' ? 'Approve terpilih' : 'Reject terpilih'}
        variant={bulkAction === 'reject' ? 'danger' : 'primary'}
        busy={bulkApproveMutation.isPending || bulkRejectMutation.isPending}
        error={bulkError}
        reason={
          bulkAction === 'reject'
            ? {
                label: 'Alasan penolakan',
                placeholder: 'Jelaskan alasan penolakan (minimal 3 karakter)...',
                required: true,
                minLength: 3,
              }
            : undefined
        }
        onClose={() => setBulkAction(null)}
        onConfirm={(reason) => {
          if (bulkAction === 'approve') {
            bulkApproveMutation.mutate(selectedIds);
          } else if (bulkAction === 'reject' && reason) {
            bulkRejectMutation.mutate({ registrationIds: selectedIds, reason });
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(reasonAction)}
        title={reasonAction?.action === 'reject' ? 'Tolak registrasi?' : 'Batalkan registrasi?'}
        description={
          reasonAction
            ? `${reasonAction.registration.participantName} (${reasonAction.registration.registrationNumber}) akan ${
                reasonAction.action === 'reject' ? 'ditolak' : 'dibatalkan'
              }. Tindakan ini tercatat di audit log.`
            : undefined
        }
        confirmLabel={
          reasonAction?.action === 'reject' ? 'Tolak registrasi' : 'Batalkan registrasi'
        }
        variant="danger"
        busy={
          reasonAction?.action === 'reject' ? rejectMutation.isPending : cancelMutation.isPending
        }
        error={
          reasonAction?.action === 'reject'
            ? rejectMutation.error instanceof ApiError
              ? rejectMutation.error.message
              : null
            : cancelMutation.error instanceof ApiError
              ? cancelMutation.error.message
              : null
        }
        reason={{
          label: 'Alasan',
          placeholder: 'Jelaskan alasan (minimal 3 karakter)...',
          required: true,
          minLength: 3,
        }}
        onClose={() => setReasonAction(null)}
        onConfirm={(reason) => {
          if (!reasonAction || !reason) {
            return;
          }
          if (reasonAction.action === 'reject') {
            rejectMutation.mutate({ registrationId: reasonAction.registration.id, reason });
          } else {
            cancelMutation.mutate({ registrationId: reasonAction.registration.id, reason });
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(reissueTarget)}
        title="Terbitkan ulang QR?"
        description="QR lama akan dicabut dan peserta menerima QR baru. Tiket lama tidak dapat digunakan lagi."
        confirmLabel="Terbitkan ulang"
        busy={reissueMutation.isPending}
        error={reissueMutation.error instanceof ApiError ? reissueMutation.error.message : null}
        onClose={() => setReissueTarget(null)}
        onConfirm={() => {
          if (reissueTarget) {
            reissueMutation.mutate(reissueTarget.id);
          }
        }}
      />
    </div>
  );
}
