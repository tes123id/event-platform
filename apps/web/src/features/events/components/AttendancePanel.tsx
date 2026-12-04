import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AttendanceRow,
  AttendanceSearchRow,
  AttendanceResult,
  EventDetail,
} from '@event-platform/shared';
import { PERMISSION_KEYS } from '@event-platform/shared';
import {
  CheckCircle2,
  LoaderCircle,
  RefreshCw,
  ScanLine,
  Search,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { apiFetch, ApiError } from '../../../lib/api';
import { useQueryState } from '../../../lib/use-query-state';
import { formatEventDateTime } from '../event-utils';

interface AttendancePanelProps {
  event: EventDetail;
}

export function AttendancePanel({ event }: AttendancePanelProps) {
  const queryClient = useQueryClient();
  const sessions = event.sessions.filter((session) => session.status === 'scheduled');
  const [sessionParam, setSessionParam] = useQueryState('session');
  const [searchParam, setSearchParam] = useQueryState('search');
  const sessionId = sessions.some((session) => session.id === sessionParam)
    ? sessionParam
    : (sessions[0]?.id ?? '');
  const [searchInput, setSearchInput] = useState(searchParam);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [manualTarget, setManualTarget] = useState<AttendanceSearchRow | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<AttendanceRow | null>(null);

  const canManual = event.permissions.includes(PERMISSION_KEYS.ATTENDANCE_MANUAL);
  const canCorrect = event.permissions.includes(PERMISSION_KEYS.ATTENDANCE_CORRECT);

  const attendanceQuery = useQuery({
    queryKey: ['event', event.id, 'attendance', sessionId],
    queryFn: async () => {
      const response = await apiFetch<{ items: AttendanceRow[] }>(
        `/events/${event.id}/sessions/${sessionId}/attendances`,
      );
      return response.data.items;
    },
    enabled: Boolean(sessionId),
    refetchInterval: 15_000,
  });

  const searchQuery = useQuery({
    queryKey: ['event', event.id, 'attendance-search', sessionId, searchParam],
    queryFn: async () => {
      const params = new URLSearchParams({ sessionId });
      if (searchParam) {
        params.set('q', searchParam);
      }
      const response = await apiFetch<{ items: AttendanceSearchRow[] }>(
        `/events/${event.id}/attendance/search?${params.toString()}`,
      );
      return response.data.items;
    },
    enabled: canManual && Boolean(sessionId),
    refetchInterval: 15_000,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({
      queryKey: ['event', event.id, 'attendance', sessionId],
    });
    void queryClient.invalidateQueries({
      queryKey: ['event', event.id, 'attendance-search', sessionId],
    });
  };

  const manualMutation = useMutation({
    mutationFn: async (registrationId: string) => {
      const response = await apiFetch<AttendanceResult>('/attendance/manual', {
        method: 'POST',
        body: JSON.stringify({ sessionId, registrationId }),
      });
      return response.data;
    },
    onSuccess: (result) => {
      setNotice(`${result.participant.name} berhasil check-in pada ${result.session.name}.`);
      setError(null);
      setManualTarget(null);
      refresh();
    },
    onError: (mutationError) => {
      setNotice(null);
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : 'Gagal melakukan check-in manual.',
      );
    },
  });

  const revokeMutation = useMutation({
    mutationFn: async (input: { attendanceId: string; reason: string }) => {
      await apiFetch(`/events/${event.id}/attendances/${input.attendanceId}/revoke`, {
        method: 'POST',
        body: JSON.stringify({ reason: input.reason }),
      });
    },
    onSuccess: () => {
      setNotice('Attendance berhasil dicabut.');
      setError(null);
      setRevokeTarget(null);
      refresh();
    },
    onError: (mutationError) => {
      setNotice(null);
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal mencabut attendance.',
      );
    },
  });

  function submitSearch(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    setSearchParam(searchInput.trim());
  }

  if (!canManual) {
    return null;
  }

  return (
    <div className="space-y-5">
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Kehadiran dan check-in</h2>
            <p className="mt-1 text-sm text-slate-500">
              Verifikasi manual tersedia di web. Scanner QR tersedia di aplikasi Flutter.
            </p>
          </div>
          <Badge variant="brand">
            <ScanLine className="size-3.5" aria-hidden="true" />
            Scanner mobile
          </Badge>
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-[280px_1fr]">
          <div>
            <p className="text-sm font-medium text-slate-700">Sesi</p>
            <SearchableSelect
              value={sessionId}
              onChange={(value) => {
                setSessionParam(value);
                setNotice(null);
                setError(null);
              }}
              options={sessions.map((session) => ({
                value: session.id,
                label: session.name,
                description: formatEventDateTime(session.startsAt, event.timezone),
              }))}
              placeholder="Belum ada sesi aktif"
              searchPlaceholder="Cari sesi..."
              ariaLabel="Pilih sesi check-in"
              disabled={sessions.length === 0}
              className="mt-1.5"
            />
          </div>

          <div>
            <form onSubmit={submitSearch} className="flex gap-2">
              <label className="relative block flex-1">
                <span className="sr-only">Cari peserta untuk check-in</span>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(eventValue) => {
                    const value = eventValue.target.value;
                    setSearchInput(value);
                    if (value.trim().length === 0) {
                      setSearchParam('');
                    }
                  }}
                  placeholder="Cari nama, email, atau nomor registrasi..."
                  className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                  disabled={!sessionId}
                />
              </label>
              <Button type="submit" variant="secondary" disabled={!sessionId}>
                Cari
              </Button>
              {searchParam ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setSearchParam('');
                    setSearchInput('');
                  }}
                >
                  Reset
                </Button>
              ) : null}
            </form>

            {searchQuery.isFetching ? (
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-500">
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                Memuat peserta...
              </p>
            ) : null}

            {searchQuery.data && searchQuery.data.length > 0 ? (
              <div className="mt-3 max-h-[420px] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                {searchQuery.data.map((participant) => (
                  <div
                    key={participant.registrationId}
                    className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        {participant.participantName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {participant.registrationNumber} · {participant.participantEmail || '—'}
                      </p>
                      {participant.checkedInAt ? (
                        <p className="mt-1 text-[11px] font-medium text-emerald-600">
                          Sudah check-in ·{' '}
                          {formatEventDateTime(participant.checkedInAt, event.timezone)}
                        </p>
                      ) : null}
                    </div>
                    {participant.checkedInAt ? (
                      <Badge variant="success" className="self-start sm:self-center">
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        Hadir
                      </Badge>
                    ) : (
                      <Button
                        size="sm"
                        onClick={() => setManualTarget(participant)}
                        disabled={manualMutation.isPending || !sessionId}
                      >
                        <UserCheck className="size-4" aria-hidden="true" />
                        Check-in
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            ) : searchQuery.isSuccess && searchParam.length >= 2 ? (
              <p className="mt-2 text-xs text-slate-500">Peserta tidak ditemukan.</p>
            ) : searchQuery.isSuccess ? (
              <p className="mt-2 text-xs text-slate-500">
                Belum ada peserta confirmed pada event ini.
              </p>
            ) : null}
          </div>
        </div>

        {notice ? (
          <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        ) : null}
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Daftar kehadiran sesi</h3>
            <p className="mt-1 text-xs text-slate-500">
              {attendanceQuery.data?.length ?? 0} peserta sudah check-in.
            </p>
          </div>
          <button
            type="button"
            onClick={refresh}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 hover:text-brand-700"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Refresh
          </button>
        </div>

        {!sessionId ? (
          <EmptyState
            icon={ScanLine}
            title="Pilih sesi terlebih dahulu"
            description="Tambahkan sesi pada event sebelum melakukan check-in."
            className="m-4 border-0 bg-transparent"
          />
        ) : attendanceQuery.isPending ? (
          <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            Memuat attendance...
          </div>
        ) : attendanceQuery.isError ? (
          <div className="p-6">
            <p className="text-sm text-rose-700">Gagal memuat attendance.</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => void attendanceQuery.refetch()}
            >
              Coba lagi
            </Button>
          </div>
        ) : attendanceQuery.data && attendanceQuery.data.length > 0 ? (
          <div className="divide-y divide-slate-100">
            {attendanceQuery.data.map((row) => (
              <div
                key={row.id}
                className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-medium text-slate-900">{row.participantName}</p>
                    <p className="text-xs text-slate-500">
                      {row.registrationNumber} ·{' '}
                      {formatEventDateTime(row.checkedInAt, event.timezone)}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {row.method === 'qr' ? 'Scan QR' : 'Manual'}
                      {row.operatorName ? ` · ${row.operatorName}` : ''}
                    </p>
                  </div>
                </div>
                {canCorrect ? (
                  <button
                    type="button"
                    onClick={() => setRevokeTarget(row)}
                    disabled={revokeMutation.isPending}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 disabled:opacity-50"
                  >
                    <XCircle className="size-3.5" aria-hidden="true" />
                    Cabut
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={ShieldCheck}
            title="Belum ada check-in"
            description="Gunakan scanner Flutter atau verifikasi manual untuk mencatat kehadiran peserta."
            className="m-4 border-0 bg-transparent"
          />
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(manualTarget)}
        title="Check-in peserta?"
        description={
          manualTarget
            ? `${manualTarget.participantName} (${manualTarget.registrationNumber}) akan dicatat hadir pada sesi terpilih.`
            : undefined
        }
        confirmLabel="Check-in"
        busy={manualMutation.isPending}
        error={manualMutation.error instanceof ApiError ? manualMutation.error.message : null}
        onClose={() => setManualTarget(null)}
        onConfirm={() => {
          if (manualTarget) {
            manualMutation.mutate(manualTarget.registrationId);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Cabut attendance?"
        description={
          revokeTarget
            ? `Attendance ${revokeTarget.participantName} akan dicabut dan peserta dapat check-in ulang.`
            : undefined
        }
        confirmLabel="Cabut attendance"
        variant="danger"
        busy={revokeMutation.isPending}
        error={revokeMutation.error instanceof ApiError ? revokeMutation.error.message : null}
        reason={{
          label: 'Alasan pencabutan',
          placeholder: 'Jelaskan alasan pencabutan (minimal 3 karakter)...',
          required: true,
          minLength: 3,
        }}
        onClose={() => setRevokeTarget(null)}
        onConfirm={(reason) => {
          if (revokeTarget && reason) {
            revokeMutation.mutate({ attendanceId: revokeTarget.id, reason });
          }
        }}
      />
    </div>
  );
}
