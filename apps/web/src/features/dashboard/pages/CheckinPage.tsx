import type {
  AttendanceResult,
  AttendanceRow,
  AttendanceSearchRow,
  OperatorContext,
} from '@event-platform/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  LoaderCircle,
  RefreshCw,
  ScanLine,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { apiFetch, ApiError } from '../../../lib/api';
import { useQueryState } from '../../../lib/use-query-state';
import { formatEventDateTime } from '../../events/event-utils';

export function CheckinPage() {
  const queryClient = useQueryClient();
  const [eventParam, setEventParam] = useQueryState('event');
  const [sessionParam, setSessionParam] = useQueryState('session');
  const [orgParam] = useQueryState('org');
  const [qParam, setQParam] = useQueryState('q');
  const [searchInput, setSearchInput] = useState(qParam);
  const [manualTarget, setManualTarget] = useState<AttendanceSearchRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const contextQuery = useQuery({
    queryKey: ['attendance-context'],
    queryFn: async () => {
      const response = await apiFetch<OperatorContext>('/attendance/context');
      return response.data;
    },
  });

  const organizationEvents =
    contextQuery.data?.events.filter((event) => !orgParam || event.organizationId === orgParam) ??
    [];
  const availableEvents = organizationEvents.filter((event) => event.sessions.length > 0);
  const event =
    availableEvents.find((item) => item.id === eventParam) ?? availableEvents[0] ?? null;
  const session =
    event?.sessions.find((item) => item.id === sessionParam) ?? event?.sessions[0] ?? null;

  useEffect(() => {
    if (event && eventParam !== event.id) {
      setEventParam(event.id);
    }
    if (session && sessionParam !== session.id) {
      setSessionParam(session.id);
    }
  }, [event, eventParam, session, sessionParam, setEventParam, setSessionParam]);

  const searchQuery = useQuery({
    queryKey: ['manual-checkin-participants', event?.id, session?.id, qParam],
    queryFn: async () => {
      const params = new URLSearchParams({ sessionId: session!.id });
      if (qParam) {
        params.set('q', qParam);
      }
      const response = await apiFetch<{ items: AttendanceSearchRow[] }>(
        `/events/${event!.id}/attendance/search?${params.toString()}`,
      );
      return response.data.items;
    },
    enabled: Boolean(event && session),
    refetchInterval: 15_000,
  });

  const attendanceQuery = useQuery({
    queryKey: ['manual-checkin-recent', event?.id, session?.id],
    queryFn: async () => {
      const response = await apiFetch<{ items: AttendanceRow[] }>(
        `/events/${event!.id}/sessions/${session!.id}/attendances`,
      );
      return response.data.items;
    },
    enabled: Boolean(event && session),
    refetchInterval: 15_000,
  });

  const manualMutation = useMutation({
    mutationFn: async (registrationId: string) => {
      const response = await apiFetch<AttendanceResult>('/attendance/manual', {
        method: 'POST',
        body: JSON.stringify({ sessionId: session!.id, registrationId }),
      });
      return response.data;
    },
    onSuccess: (result) => {
      setNotice(`${result.participant.name} berhasil check-in pada ${result.session.name}.`);
      setError(null);
      setManualTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['manual-checkin-participants'] });
      void queryClient.invalidateQueries({ queryKey: ['manual-checkin-recent'] });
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

  function changeEvent(value: string) {
    setEventParam(value);
    setSessionParam('');
    setQParam('');
    setSearchInput('');
    setNotice(null);
    setError(null);
  }

  function changeSession(value: string) {
    setSessionParam(value);
    setQParam('');
    setSearchInput('');
    setNotice(null);
    setError(null);
  }

  function submitSearch(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    setQParam(searchInput.trim());
  }

  function refresh() {
    void searchQuery.refetch();
    void attendanceQuery.refetch();
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Operasional"
        title="Check-in Manual"
        description="Pilih event dan sesi, lalu check-in peserta langsung dari halaman ini tanpa membuka detail event."
        actions={
          <Badge variant="brand">
            <ScanLine className="size-3.5" aria-hidden="true" />
            Manual check-in
          </Badge>
        }
      />

      {contextQuery.isPending ? (
        <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          Memuat event...
        </Card>
      ) : contextQuery.isError ? (
        <Card className="p-6">
          <p className="text-sm text-rose-700">Gagal memuat event untuk check-in.</p>
          <Button variant="secondary" className="mt-3" onClick={() => void contextQuery.refetch()}>
            <RefreshCw className="size-4" aria-hidden="true" />
            Coba lagi
          </Button>
        </Card>
      ) : availableEvents.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="Belum ada event yang dapat di-check-in"
          description={
            orgParam
              ? 'Tidak ada event published/ongoing dengan sesi aktif pada organisasi ini.'
              : 'Anda belum ditugaskan ke event dengan sesi aktif.'
          }
          className="bg-white py-16"
        />
      ) : event && session ? (
        <>
          <Card className="p-5">
            <div className="grid gap-3 lg:grid-cols-[1fr_1fr_1.2fr_auto] lg:items-end">
              <div>
                <p className="text-xs font-medium text-slate-500">Event</p>
                <SearchableSelect
                  value={event.id}
                  onChange={changeEvent}
                  options={availableEvents.map((item) => ({
                    value: item.id,
                    label: item.name,
                    description: formatEventDateTime(item.sessions[0]!.startsAt, item.timezone),
                  }))}
                  searchPlaceholder="Cari event..."
                  ariaLabel="Pilih event check-in"
                  className="mt-1"
                />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Sesi</p>
                <SearchableSelect
                  value={session.id}
                  onChange={changeSession}
                  options={event.sessions.map((item) => ({
                    value: item.id,
                    label: item.name,
                    description: formatEventDateTime(item.startsAt, event.timezone),
                  }))}
                  searchPlaceholder="Cari sesi..."
                  ariaLabel="Pilih sesi check-in"
                  className="mt-1"
                />
              </div>
              <form id="manual-checkin-search" onSubmit={submitSearch}>
                <label className="text-xs font-medium text-slate-500">
                  Cari peserta
                  <span className="relative mt-1 block">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchInput}
                      onChange={(eventValue) => setSearchInput(eventValue.target.value)}
                      placeholder="Nama, email, atau no. registrasi..."
                      className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                    />
                  </span>
                </label>
              </form>
              <div className="flex gap-2">
                <Button type="submit" form="manual-checkin-search" variant="secondary">
                  Cari
                </Button>
                <Button variant="ghost" size="sm" onClick={refresh}>
                  <RefreshCw className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                {formatEventDateTime(session.startsAt, event.timezone)} —{' '}
                {formatEventDateTime(session.endsAt, event.timezone)}
              </span>
              <Link
                to={`/app/events/${event.id}?tab=attendance`}
                className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:text-brand-700"
              >
                Kelola event dan sesi
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          </Card>

          {notice ? (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
              {notice}
            </p>
          ) : null}
          {error ? (
            <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              {error}
            </p>
          ) : null}

          <div className="grid gap-5 xl:grid-cols-[1.25fr_0.75fr]">
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-5">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Peserta confirmed</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {qParam ? `Hasil pencarian “${qParam}”` : 'Semua peserta yang dapat check-in'}
                  </p>
                </div>
                <Badge variant="neutral">{searchQuery.data?.length ?? 0} peserta</Badge>
              </div>

              {searchQuery.isPending ? (
                <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  Memuat peserta...
                </div>
              ) : searchQuery.isError ? (
                <div className="p-6">
                  <p className="text-sm text-rose-700">Gagal memuat peserta.</p>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mt-3"
                    onClick={() => void searchQuery.refetch()}
                  >
                    Coba lagi
                  </Button>
                </div>
              ) : searchQuery.data && searchQuery.data.length > 0 ? (
                <div className="max-h-[560px] divide-y divide-slate-100 overflow-y-auto">
                  {searchQuery.data.map((participant) => (
                    <div
                      key={participant.registrationId}
                      className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-900">
                          {participant.participantName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {participant.registrationNumber} · {participant.participantEmail || '—'}
                        </p>
                        {participant.checkedInAt ? (
                          <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600">
                            <CheckCircle2 className="size-3" aria-hidden="true" />
                            Check-in {formatEventDateTime(participant.checkedInAt, event.timezone)}
                          </p>
                        ) : null}
                      </div>
                      {participant.checkedInAt ? (
                        <Badge variant="success">Hadir</Badge>
                      ) : (
                        <Button
                          size="sm"
                          onClick={() => setManualTarget(participant)}
                          disabled={manualMutation.isPending}
                        >
                          <UserCheck className="size-4" aria-hidden="true" />
                          Check-in
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={Users}
                  title={qParam ? 'Peserta tidak ditemukan' : 'Belum ada peserta confirmed'}
                  description={
                    qParam
                      ? 'Coba kata kunci lain atau reset pencarian.'
                      : 'Tambahkan peserta dari detail event atau open registration.'
                  }
                  className="m-4 border-0 bg-transparent"
                />
              )}
            </Card>

            <Card className="overflow-hidden">
              <div className="border-b border-slate-100 p-5">
                <h2 className="text-base font-semibold text-slate-900">Check-in terbaru</h2>
                <p className="mt-1 text-sm text-slate-500">
                  {attendanceQuery.data?.length ?? 0} peserta sudah hadir pada sesi ini.
                </p>
              </div>
              {attendanceQuery.isPending ? (
                <div className="flex items-center justify-center p-8 text-slate-400">
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                </div>
              ) : attendanceQuery.data && attendanceQuery.data.length > 0 ? (
                <div className="max-h-[560px] divide-y divide-slate-100 overflow-y-auto">
                  {attendanceQuery.data.map((row) => (
                    <div key={row.id} className="p-4">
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
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={CheckCircle2}
                  title="Belum ada check-in"
                  description="Check-in peserta pertama dari daftar di samping."
                  className="m-4 border-0 bg-transparent"
                />
              )}
            </Card>
          </div>
        </>
      ) : (
        <EmptyState
          icon={CalendarDays}
          title="Event ini belum memiliki sesi aktif"
          description="Tambahkan sesi terlebih dahulu dari detail event."
          className="bg-white py-16"
        />
      )}

      <ConfirmDialog
        open={Boolean(manualTarget)}
        title="Check-in peserta?"
        description={
          manualTarget && event && session
            ? `${manualTarget.participantName} (${manualTarget.registrationNumber}) akan dicatat hadir pada ${session.name} — ${event.name}.`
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
    </div>
  );
}
