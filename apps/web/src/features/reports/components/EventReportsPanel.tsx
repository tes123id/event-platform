import type {
  EventDetail,
  EventReportAttendance,
  EventReportOverview,
  EventReportParticipantsResult,
  RegistrationStatus,
} from '@event-platform/shared';
import { PERMISSION_KEYS } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, LoaderCircle, RefreshCw, Search, Users, XCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { BadgeVariant } from '../../../components/ui/Badge';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { StatCard } from '../../../components/ui/StatCard';
import { apiFetch, ApiError } from '../../../lib/api';
import { useQueryFilters, useQueryNumberState, useQueryState } from '../../../lib/use-query-state';
import { formatEventDateTime } from '../../events/event-utils';
import { formatPercent, reportDownloadUrl } from '../report-utils';
import { DownloadReportButton } from './DownloadReportButton';
import { TimelineChart } from './TimelineChart';

interface EventReportsPanelProps {
  event: EventDetail;
}

type ReportTab = 'overview' | 'attendance' | 'participants';

const statusLabels: Record<RegistrationStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  waitlisted: 'Waitlisted',
};

const statusVariants: Record<RegistrationStatus, BadgeVariant> = {
  pending: 'warning',
  confirmed: 'success',
  rejected: 'danger',
  cancelled: 'neutral',
  waitlisted: 'info',
};

const controlClass =
  'h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20';

function queryString(values: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== '') {
      params.set(key, String(value));
    }
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

export function EventReportsPanel({ event }: EventReportsPanelProps) {
  const updateFilters = useQueryFilters();
  const [reportTabParam, setReportTabParam] = useQueryState('reportTab', 'overview');
  const activeTab: ReportTab =
    reportTabParam === 'attendance' || reportTabParam === 'participants'
      ? reportTabParam
      : 'overview';
  const [appliedFrom] = useQueryState('dateFrom');
  const [appliedTo] = useQueryState('dateTo');
  const [dateFrom, setDateFrom] = useState(appliedFrom);
  const [dateTo, setDateTo] = useState(appliedTo);

  const [sessionFilter] = useQueryState('session');
  const [attendanceSearch] = useQueryState('attendanceSearch');
  const [attendanceSearchInput, setAttendanceSearchInput] = useState(attendanceSearch);
  const [attendancePage, setAttendancePage] = useQueryNumberState('attendancePage');

  const [statusParam] = useQueryState('reportStatus');
  const status = Object.hasOwn(statusLabels, statusParam)
    ? (statusParam as RegistrationStatus)
    : '';
  const [search] = useQueryState('reportSearch');
  const [searchInput, setSearchInput] = useState(search);
  const [participantsPage, setParticipantsPage] = useQueryNumberState('reportPage');

  const canExport = event.permissions.includes(PERMISSION_KEYS.REPORT_EXPORT);

  const overviewQuery = useQuery({
    queryKey: ['event-report', event.id, 'overview', appliedFrom, appliedTo],
    queryFn: async () => {
      const response = await apiFetch<EventReportOverview>(
        `/events/${event.id}/reports/overview${queryString({
          dateFrom: appliedFrom,
          dateTo: appliedTo,
        })}`,
      );
      return response.data;
    },
  });

  const attendanceQuery = useQuery({
    queryKey: [
      'event-report',
      event.id,
      'attendance',
      appliedFrom,
      appliedTo,
      sessionFilter,
      attendanceSearch,
      attendancePage,
    ],
    queryFn: async () => {
      const response = await apiFetch<EventReportAttendance>(
        `/events/${event.id}/reports/attendance${queryString({
          dateFrom: appliedFrom,
          dateTo: appliedTo,
          sessionId: sessionFilter,
          search: attendanceSearch,
          page: attendancePage,
          limit: 20,
        })}`,
      );
      return response.data;
    },
    enabled: activeTab === 'attendance',
  });

  const participantsQuery = useQuery({
    queryKey: [
      'event-report',
      event.id,
      'participants',
      appliedFrom,
      appliedTo,
      status,
      search,
      participantsPage,
    ],
    queryFn: async () => {
      const response = await apiFetch<EventReportParticipantsResult>(
        `/events/${event.id}/reports/participants${queryString({
          dateFrom: appliedFrom,
          dateTo: appliedTo,
          status: status || undefined,
          search: search || undefined,
          page: participantsPage,
          limit: 20,
        })}`,
      );
      return response.data;
    },
    enabled: activeTab === 'participants',
  });

  const overview = overviewQuery.data;
  const attendance = attendanceQuery.data;
  const participants = participantsQuery.data;

  function applyRange(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    updateFilters({
      dateFrom,
      dateTo,
      attendancePage: null,
      reportPage: null,
    });
  }

  function resetRange() {
    setDateFrom('');
    setDateTo('');
    updateFilters({
      dateFrom: null,
      dateTo: null,
      attendancePage: null,
      reportPage: null,
    });
  }

  function submitAttendanceSearch(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    updateFilters({
      attendanceSearch: attendanceSearchInput.trim(),
      attendancePage: null,
    });
  }

  function submitParticipantSearch(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    updateFilters({
      reportSearch: searchInput.trim(),
      reportPage: null,
    });
  }

  const tabs: Array<{ id: ReportTab; label: string }> = [
    { id: 'overview', label: 'Ringkasan' },
    { id: 'attendance', label: 'Kehadiran' },
    { id: 'participants', label: 'Peserta' },
  ];

  return (
    <div className="space-y-5">
      <Card className="p-5 print:hidden">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Laporan event</h2>
            <p className="mt-1 text-sm text-slate-500">
              Angka dashboard dan laporan memakai sumber data yang sama.
            </p>
            <div className="mt-3 flex gap-1 rounded-lg bg-slate-100 p-1">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setReportTabParam(tab.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    activeTab === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={applyRange} className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-medium text-slate-500">
              Dari
              <input
                type="date"
                value={dateFrom}
                onChange={(eventValue) => setDateFrom(eventValue.target.value)}
                className={`${controlClass} mt-1 block`}
              />
            </label>
            <label className="text-xs font-medium text-slate-500">
              Sampai
              <input
                type="date"
                value={dateTo}
                onChange={(eventValue) => setDateTo(eventValue.target.value)}
                className={`${controlClass} mt-1 block`}
              />
            </label>
            <Button type="submit" variant="secondary">
              <CalendarDays className="size-4" aria-hidden="true" />
              Terapkan
            </Button>
            {appliedFrom || appliedTo ? (
              <Button type="button" variant="ghost" onClick={resetRange}>
                Reset
              </Button>
            ) : null}
          </form>
        </div>
      </Card>

      {activeTab === 'overview' ? (
        <OverviewTab query={overviewQuery} event={event} overview={overview} />
      ) : null}

      {activeTab === 'attendance' ? (
        <AttendanceTab
          event={event}
          query={attendanceQuery}
          data={attendance}
          canExport={canExport}
          dateFrom={appliedFrom}
          dateTo={appliedTo}
          sessionFilter={sessionFilter}
          onSessionFilter={(value) => {
            updateFilters({ session: value, attendancePage: null });
          }}
          searchInput={attendanceSearchInput}
          onSearchInput={setAttendanceSearchInput}
          onSearch={submitAttendanceSearch}
          search={attendanceSearch}
          page={attendancePage}
          onPage={setAttendancePage}
        />
      ) : null}

      {activeTab === 'participants' ? (
        <ParticipantsTab
          event={event}
          query={participantsQuery}
          data={participants}
          canExport={canExport}
          dateFrom={appliedFrom}
          dateTo={appliedTo}
          status={status}
          onStatus={(value) => {
            updateFilters({ reportStatus: value, reportPage: null });
          }}
          searchInput={searchInput}
          onSearchInput={setSearchInput}
          onSearch={submitParticipantSearch}
          search={search}
          page={participantsPage}
          onPage={setParticipantsPage}
        />
      ) : null}
    </div>
  );
}

function QueryError({
  query,
}: {
  query: { isError: boolean; error: unknown; refetch: () => void };
}) {
  if (!query.isError) {
    return null;
  }

  return (
    <Card className="p-6">
      <p className="text-sm text-rose-700">
        {query.error instanceof ApiError ? query.error.message : 'Gagal memuat laporan.'}
      </p>
      <Button variant="secondary" size="sm" className="mt-3" onClick={query.refetch}>
        <RefreshCw className="size-4" aria-hidden="true" />
        Coba lagi
      </Button>
    </Card>
  );
}

function LoadingCard() {
  return (
    <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
      Memuat laporan...
    </Card>
  );
}

function OverviewTab({
  event,
  overview,
  query,
}: {
  event: EventDetail;
  overview: EventReportOverview | undefined;
  query: { isPending: boolean; isError: boolean; error: unknown; refetch: () => void };
}) {
  if (query.isPending) {
    return <LoadingCard />;
  }
  if (query.isError) {
    return <QueryError query={query} />;
  }
  if (!overview) {
    return null;
  }

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total registrasi"
          value={String(overview.registrations.total)}
          hint={`${overview.registrations.confirmed} confirmed · ${overview.registrations.pending} pending`}
          icon={Users}
        />
        <StatCard
          label="Peserta unik hadir"
          value={String(overview.attendance.uniqueAttendees)}
          hint="Minimal satu attendance valid"
          icon={Users}
          tone="emerald"
        />
        <StatCard
          label="Attendance rate"
          value={formatPercent(overview.attendance.attendanceRate)}
          hint="Confirmed registrations"
          icon={CalendarDays}
          tone="amber"
        />
        <StatCard
          label="No-show"
          value={String(overview.attendance.noShow)}
          hint="Confirmed tanpa attendance"
          icon={XCircle}
          tone="sky"
        />
      </div>

      <TimelineChart
        title="Registrasi per tanggal"
        description={`Tren registrasi ${event.name} sesuai filter tanggal.`}
        points={overview.timeline}
      />

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 p-5">
          <h2 className="text-base font-semibold text-slate-900">Kehadiran per sesi</h2>
          <p className="mt-1 text-sm text-slate-500">
            Persentase dihitung dari registrasi confirmed.
          </p>
        </div>
        {overview.sessions.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title="Belum ada sesi"
            description="Tambahkan sesi event untuk melihat laporan kehadiran."
            className="m-4 border-0 bg-transparent"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Sesi</th>
                  <th className="px-5 py-3 font-semibold">Waktu</th>
                  <th className="px-5 py-3 font-semibold">Hadir</th>
                  <th className="px-5 py-3 font-semibold">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overview.sessions.map((session) => (
                  <tr key={session.id}>
                    <td className="px-5 py-3 font-medium text-slate-900">{session.name}</td>
                    <td className="px-5 py-3 text-slate-500">
                      {formatEventDateTime(session.startsAt, event.timezone)}
                    </td>
                    <td className="px-5 py-3 text-slate-700">
                      {session.checkedIn} / {session.eligible}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${Math.min(session.attendanceRate, 100)}%` }}
                          />
                        </div>
                        <span className="text-xs font-medium text-slate-600">
                          {formatPercent(session.attendanceRate)}
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function AttendanceTab({
  event,
  data,
  query,
  canExport,
  dateFrom,
  dateTo,
  sessionFilter,
  onSessionFilter,
  searchInput,
  onSearchInput,
  onSearch,
  search,
  page,
  onPage,
}: {
  event: EventDetail;
  data: EventReportAttendance | undefined;
  query: { isPending: boolean; isError: boolean; error: unknown; refetch: () => void };
  canExport: boolean;
  dateFrom: string;
  dateTo: string;
  sessionFilter: string;
  onSessionFilter: (value: string) => void;
  searchInput: string;
  onSearchInput: (value: string) => void;
  onSearch: (event: FormEvent<HTMLFormElement>) => void;
  search: string;
  page: number;
  onPage: (page: number) => void;
}) {
  const exportUrl = reportDownloadUrl(`/events/${event.id}/reports/attendance/export`, {
    format: 'csv',
    dateFrom,
    dateTo,
    sessionId: sessionFilter,
    search,
  });

  return (
    <>
      <Card className="p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
            <div className="text-xs font-medium text-slate-500">
              Sesi
              <SearchableSelect
                value={sessionFilter}
                onChange={onSessionFilter}
                options={[
                  { value: '', label: 'Semua sesi' },
                  ...event.sessions
                    .filter((session) => session.status !== 'archived')
                    .map((session) => ({
                      value: session.id,
                      label: session.name,
                    })),
                ]}
                searchPlaceholder="Cari sesi..."
                ariaLabel="Filter sesi laporan"
                className="mt-1 w-full sm:w-56"
              />
            </div>
            <form onSubmit={onSearch} className="flex w-full items-end gap-2 sm:w-auto">
              <label className="min-w-0 flex-1 text-xs font-medium text-slate-500 sm:flex-none">
                Cari peserta
                <input
                  type="search"
                  value={searchInput}
                  onChange={(eventValue) => onSearchInput(eventValue.target.value)}
                  placeholder="Nama, email, no. registrasi"
                  className={`${controlClass} mt-1 block w-full sm:w-60`}
                />
              </label>
              <Button type="submit" variant="secondary" className="shrink-0">
                <Search className="size-4" aria-hidden="true" />
                Cari
              </Button>
            </form>
          </div>
          {canExport ? <DownloadReportButton url={exportUrl} label="Export CSV" /> : null}
        </div>
      </Card>

      {query.isPending ? <LoadingCard /> : query.isError ? <QueryError query={query} /> : null}

      {data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Eligible"
              value={String(data.summary.eligible)}
              hint="Registrasi confirmed"
              icon={Users}
            />
            <StatCard
              label="Sudah hadir"
              value={String(data.summary.checkedIn)}
              hint="Unik pada filter sesi"
              icon={Users}
              tone="emerald"
            />
            <StatCard
              label="Belum hadir"
              value={String(data.summary.noShow)}
              hint="No-show pada filter"
              icon={XCircle}
              tone="amber"
            />
            <StatCard
              label="Attendance rate"
              value={formatPercent(data.summary.attendanceRate)}
              hint="Hadir / eligible"
              icon={CalendarDays}
              tone="sky"
            />
          </div>

          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 p-5">
              <h2 className="text-base font-semibold text-slate-900">Matriks kehadiran</h2>
              <p className="mt-1 text-sm text-slate-500">
                {data.items.length} peserta pada halaman ini.
              </p>
            </div>
            {data.items.length === 0 ? (
              <EmptyState
                icon={Users}
                title="Belum ada peserta"
                description="Tidak ada registrasi confirmed yang cocok dengan filter."
                className="m-4 border-0 bg-transparent"
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Peserta</th>
                      <th className="px-5 py-3 font-semibold">No. Registrasi</th>
                      {data.sessions.map((session) => (
                        <th key={session.id} className="px-5 py-3 font-semibold">
                          <div>{session.name}</div>
                          <div className="mt-1 font-normal normal-case text-slate-400">
                            {session.checkedIn}/{session.eligible} ·{' '}
                            {formatPercent(session.attendanceRate)}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.items.map((row) => (
                      <tr key={row.registrationId}>
                        <td className="px-5 py-3">
                          <p className="font-medium text-slate-900">{row.participantName}</p>
                          <p className="text-xs text-slate-500">{row.participantEmail || '—'}</p>
                        </td>
                        <td className="px-5 py-3 font-mono text-xs text-slate-500">
                          {row.registrationNumber}
                        </td>
                        {row.sessions.map((entry) => (
                          <td key={entry.sessionId} className="px-5 py-3">
                            {entry.checkedInAt ? (
                              <div>
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                                  Hadir
                                </span>
                                <p className="text-xs text-slate-500">
                                  {formatEventDateTime(entry.checkedInAt, event.timezone)}
                                </p>
                                <p className="text-[11px] uppercase tracking-wide text-slate-400">
                                  {entry.method === 'qr' ? 'Scan QR' : 'Manual'}
                                </p>
                              </div>
                            ) : (
                              <span className="text-xs text-rose-500">Tidak hadir</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
              <p className="text-xs text-slate-500">
                Halaman {data.meta.page} dari {Math.max(data.meta.totalPages, 1)} ·{' '}
                {data.meta.total} peserta
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => onPage(page - 1)}
                >
                  Sebelumnya
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= data.meta.totalPages}
                  onClick={() => onPage(page + 1)}
                >
                  Berikutnya
                </Button>
              </div>
            </div>
          </Card>
        </>
      ) : null}
    </>
  );
}

function ParticipantsTab({
  event,
  data,
  query,
  canExport,
  dateFrom,
  dateTo,
  status,
  onStatus,
  searchInput,
  onSearchInput,
  onSearch,
  search,
  page,
  onPage,
}: {
  event: EventDetail;
  data: EventReportParticipantsResult | undefined;
  query: { isPending: boolean; isError: boolean; error: unknown; refetch: () => void };
  canExport: boolean;
  dateFrom: string;
  dateTo: string;
  status: RegistrationStatus | '';
  onStatus: (value: RegistrationStatus | '') => void;
  searchInput: string;
  onSearchInput: (value: string) => void;
  onSearch: (event: FormEvent<HTMLFormElement>) => void;
  search: string;
  page: number;
  onPage: (page: number) => void;
}) {
  const exportUrl = reportDownloadUrl(`/events/${event.id}/reports/participants/export`, {
    format: 'csv',
    dateFrom,
    dateTo,
    status: status || undefined,
    search,
  });

  return (
    <>
      <Card className="p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
            <div className="text-xs font-medium text-slate-500">
              Status
              <SearchableSelect
                value={status}
                onChange={(value) => onStatus(value as RegistrationStatus | '')}
                options={[
                  { value: '', label: 'Semua status' },
                  ...Object.entries(statusLabels).map(([value, label]) => ({
                    value,
                    label,
                  })),
                ]}
                searchPlaceholder="Cari status..."
                ariaLabel="Filter status peserta"
                className="mt-1 w-full sm:w-44"
              />
            </div>
            <form onSubmit={onSearch} className="flex w-full items-end gap-2 sm:w-auto">
              <label className="min-w-0 flex-1 text-xs font-medium text-slate-500 sm:flex-none">
                Cari peserta
                <input
                  type="search"
                  value={searchInput}
                  onChange={(eventValue) => onSearchInput(eventValue.target.value)}
                  placeholder="Nama, email, no. registrasi"
                  className={`${controlClass} mt-1 block w-full sm:w-60`}
                />
              </label>
              <Button type="submit" variant="secondary" className="shrink-0">
                <Search className="size-4" aria-hidden="true" />
                Cari
              </Button>
            </form>
          </div>
          {canExport ? <DownloadReportButton url={exportUrl} label="Export CSV" /> : null}
        </div>
      </Card>

      {query.isPending ? <LoadingCard /> : query.isError ? <QueryError query={query} /> : null}

      {data ? (
        <Card className="overflow-hidden">
          {data.items.length === 0 ? (
            <EmptyState
              icon={Users}
              title="Belum ada peserta"
              description="Tidak ada registrasi yang cocok dengan filter."
              className="m-4 border-0 bg-transparent"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Peserta</th>
                    <th className="px-5 py-3 font-semibold">No. Registrasi</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                    <th className="px-5 py-3 font-semibold">Terdaftar</th>
                    <th className="px-5 py-3 font-semibold">Sesi hadir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.items.map((row) => (
                    <tr key={row.id}>
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">{row.participantName}</p>
                        <p className="text-xs text-slate-500">{row.participantEmail || '—'}</p>
                        <p className="text-xs text-slate-400">
                          {row.participantInstitution || row.participantPhone || ''}
                        </p>
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-500">
                        {row.registrationNumber}
                      </td>
                      <td className="px-5 py-3">
                        <Badge variant={statusVariants[row.status]}>
                          {statusLabels[row.status]}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-slate-500">
                        {formatEventDateTime(row.registeredAt, event.timezone)}
                      </td>
                      <td className="px-5 py-3 text-slate-700">{row.checkedInSessions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
            <p className="text-xs text-slate-500">
              Halaman {data.meta.page} dari {Math.max(data.meta.totalPages, 1)} · {data.meta.total}{' '}
              registrasi
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => onPage(page - 1)}
              >
                Sebelumnya
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= data.meta.totalPages}
                onClick={() => onPage(page + 1)}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        </Card>
      ) : null}
    </>
  );
}
