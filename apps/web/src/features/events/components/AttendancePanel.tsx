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
import { EmptyState } from '../../../components/ui/EmptyState';
import { apiFetch, ApiError } from '../../../lib/api';
import { formatEventDateTime } from '../event-utils';

interface AttendancePanelProps {
  event: EventDetail;
}

export function AttendancePanel({ event }: AttendancePanelProps) {
  const queryClient = useQueryClient();
  const sessions = event.sessions.filter((session) => session.status === 'scheduled');
  const [sessionId, setSessionId] = useState(sessions[0]?.id ?? '');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    queryKey: ['event', event.id, 'attendance-search', search],
    queryFn: async () => {
      const response = await apiFetch<{ items: AttendanceSearchRow[] }>(
        `/events/${event.id}/attendance/search?q=${encodeURIComponent(search)}`,
      );
      return response.data.items;
    },
    enabled: canManual && search.length >= 2,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({
      queryKey: ['event', event.id, 'attendance', sessionId],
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
      setSearch('');
      setSearchInput('');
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
    mutationFn: async (attendanceId: string) => {
      const reason = window.prompt('Alasan mencabut attendance:');
      if (!reason || reason.trim().length < 3) {
        throw new Error('Alasan minimal 3 karakter.');
      }
      await apiFetch(`/events/${event.id}/attendances/${attendanceId}/revoke`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
    },
    onSuccess: () => {
      setNotice('Attendance berhasil dicabut.');
      setError(null);
      refresh();
    },
    onError: (mutationError) => {
      setNotice(null);
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : mutationError instanceof Error
            ? mutationError.message
            : 'Gagal mencabut attendance.',
      );
    },
  });

  function submitSearch(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    setSearch(searchInput.trim());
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

        <div className="mt-5 grid gap-4 lg:grid-cols-[260px_1fr]">
          <label className="block text-sm font-medium text-slate-700">
            Sesi
            <select
              value={sessionId}
              onChange={(eventValue) => {
                setSessionId(eventValue.target.value);
                setNotice(null);
                setError(null);
              }}
              className="mt-1.5 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
            >
              {sessions.length === 0 ? (
                <option value="">Belum ada sesi aktif</option>
              ) : (
                sessions.map((session) => (
                  <option key={session.id} value={session.id}>
                    {session.name} · {formatEventDateTime(session.startsAt, event.timezone)}
                  </option>
                ))
              )}
            </select>
          </label>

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
                    setSearchInput(eventValue.target.value);
                    if (eventValue.target.value.trim().length < 2) {
                      setSearch('');
                    }
                  }}
                  placeholder="Cari nama, email, atau nomor registrasi..."
                  className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                  disabled={!sessionId}
                />
              </label>
              <Button
                type="submit"
                variant="secondary"
                disabled={!sessionId || !searchInput.trim()}
              >
                Cari
              </Button>
            </form>

            {searchQuery.isFetching ? (
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-500">
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                Mencari peserta...
              </p>
            ) : searchQuery.data && searchQuery.data.length > 0 ? (
              <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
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
                    </div>
                    <Button
                      size="sm"
                      onClick={() => manualMutation.mutate(participant.registrationId)}
                      disabled={manualMutation.isPending || !sessionId}
                    >
                      <UserCheck className="size-4" aria-hidden="true" />
                      Check-in
                    </Button>
                  </div>
                ))}
              </div>
            ) : search.length >= 2 && searchQuery.isSuccess ? (
              <p className="mt-2 text-xs text-slate-500">Peserta tidak ditemukan.</p>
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
                    onClick={() => revokeMutation.mutate(row.id)}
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
    </div>
  );
}
