import type { OrganizationDashboard, OrganizationSummary } from '@event-platform/shared';
import { PERMISSION_KEYS, ROLE_KEYS } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  LoaderCircle,
  Plus,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { buttonClasses } from '../../../components/ui/Button';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatCard } from '../../../components/ui/StatCard';
import { apiFetch, ApiError } from '../../../lib/api';
import { useQueryFilters, useQueryState } from '../../../lib/use-query-state';
import { useAuth } from '../../auth/AuthProvider';
import {
  eventStatusLabel,
  eventStatusVariant,
  formatEventDateTime,
} from '../../events/event-utils';
import { TimelineChart } from '../../reports/components/TimelineChart';
import { formatPercent } from '../../reports/report-utils';

const controlClass =
  'h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20';

function queryString(values: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value) {
      params.set(key, value);
    }
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

export function DashboardPage() {
  const { user } = useAuth();
  const updateFilters = useQueryFilters();
  const [organizationParam] = useQueryState('org');
  const [appliedFrom] = useQueryState('dateFrom');
  const [appliedTo] = useQueryState('dateTo');
  const [dateFrom, setDateFrom] = useState(appliedFrom);
  const [dateTo, setDateTo] = useState(appliedTo);

  const organizationsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => {
      const response = await apiFetch<{ items: OrganizationSummary[] }>('/organizations');
      return response.data.items;
    },
  });

  const creationAccessQuery = useQuery({
    queryKey: ['organizations', 'creation-access'],
    queryFn: async () => {
      const response = await apiFetch<{
        creationAccess: {
          maxActiveEvents: number | null;
          activeEventsCount: number;
          remainingActiveEvents: number | null;
        };
      }>('/organizations/creation-access');
      return response.data.creationAccess;
    },
    enabled: !user?.isSuperAdmin,
  });

  const organizations = organizationsQuery.data ?? [];
  const activeOrganizationId = organizationParam || organizations[0]?.id || '';
  const organization = organizations.find((item) => item.id === activeOrganizationId);
  const canCreateOrganization = Boolean(user?.isSuperAdmin || user?.canCreateOrganization);
  const creationAccess = creationAccessQuery.data;
  const activeEventLimitReached = Boolean(
    !user?.isSuperAdmin &&
      organization?.membership?.roleKey === ROLE_KEYS.ORG_OWNER &&
      creationAccess &&
      creationAccess.maxActiveEvents !== null &&
      creationAccess.remainingActiveEvents !== null &&
      creationAccess.remainingActiveEvents <= 0,
  );
  const canCreateEvent =
    (organization?.membership?.permissions.includes(PERMISSION_KEYS.EVENT_CREATE) ?? false) &&
    !activeEventLimitReached;

  const dashboardQuery = useQuery({
    queryKey: ['organization-dashboard', activeOrganizationId, appliedFrom, appliedTo],
    queryFn: async () => {
      const response = await apiFetch<OrganizationDashboard>(
        `/organizations/${activeOrganizationId}/reports/dashboard${queryString({
          dateFrom: appliedFrom,
          dateTo: appliedTo,
        })}`,
      );
      return response.data;
    },
    enabled: Boolean(activeOrganizationId),
  });

  const dashboard = dashboardQuery.data;

  function applyFilter(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    updateFilters({ dateFrom, dateTo });
  }

  function resetFilter() {
    setDateFrom('');
    setDateTo('');
    updateFilters({ dateFrom: null, dateTo: null });
  }

  if (organizationsQuery.isPending) {
    return (
      <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        Memuat organisasi...
      </Card>
    );
  }

  if (organizationsQuery.isError) {
    return (
      <Card className="p-8">
        <p className="text-sm text-rose-700">
          {organizationsQuery.error instanceof ApiError
            ? organizationsQuery.error.message
            : 'Gagal memuat organisasi.'}
        </p>
        <Button
          variant="secondary"
          className="mt-4"
          onClick={() => void organizationsQuery.refetch()}
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          Coba lagi
        </Button>
      </Card>
    );
  }

  if (organizations.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Workspace"
          title={`Halo, ${user?.name ?? 'Organizer'}`}
          description={
            canCreateOrganization
              ? 'Belum ada organisasi yang dapat dikelola. Buat organisasi pertama untuk mulai mengelola event.'
              : 'Belum ada organisasi yang dapat dikelola.'
          }
        />
        <EmptyState
          icon={CalendarDays}
          title="Belum ada organisasi"
          description="Dashboard analitik akan aktif setelah organisasi dan event tersedia."
          className="bg-white py-16"
          action={
            canCreateOrganization ? (
              <Link
                to="/app/organizations/new"
                className={buttonClasses({ className: 'w-fit' })}
              >
                <Plus className="size-4" aria-hidden="true" />
                Buat Organisasi
              </Link>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title={`Halo, ${user?.name ?? 'Organizer'}`}
        description="Ringkasan event, registrasi, dan kehadiran organisasi. Filter berlaku pada tanggal mulai event."
        actions={
          <>
            {user?.isSuperAdmin ? (
              <Link to="/admin" className={buttonClasses({ variant: 'secondary', size: 'md' })}>
                <ShieldCheck className="size-4" aria-hidden="true" />
                Admin Platform
              </Link>
            ) : null}
            <Link to="/app/events" className={buttonClasses({ variant: 'secondary', size: 'md' })}>
              Lihat Event
            </Link>
            {canCreateEvent ? (
              <Link to="/app/events/new" className={buttonClasses({ size: 'md' })}>
                Buat Event
              </Link>
            ) : null}
          </>
        }
      />

      <Card className="p-5">
        <form onSubmit={applyFilter} className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-medium text-slate-500">
            Dari tanggal event
            <input
              type="date"
              value={dateFrom}
              onChange={(eventValue) => setDateFrom(eventValue.target.value)}
              className={`${controlClass} mt-1 block`}
            />
          </label>
          <label className="text-xs font-medium text-slate-500">
            Sampai tanggal event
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
            <Button type="button" variant="ghost" onClick={resetFilter}>
              Reset
            </Button>
          ) : null}
        </form>
      </Card>

      {dashboardQuery.isPending ? (
        <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          Memuat dashboard...
        </Card>
      ) : dashboardQuery.isError ? (
        <Card className="p-8">
          <p className="text-sm text-rose-700">
            {dashboardQuery.error instanceof ApiError
              ? dashboardQuery.error.message
              : 'Gagal memuat dashboard.'}
          </p>
          <Button
            variant="secondary"
            className="mt-4"
            onClick={() => void dashboardQuery.refetch()}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Coba lagi
          </Button>
        </Card>
      ) : dashboard ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Event"
              value={String(dashboard.totals.events)}
              hint={`${dashboard.totals.activeEvents} aktif · ${dashboard.totals.upcomingEvents} mendatang`}
              icon={CalendarDays}
            />
            <StatCard
              label="Total registrasi"
              value={String(dashboard.totals.registrations)}
              hint={`${dashboard.totals.confirmed} confirmed`}
              icon={Users}
              tone="sky"
            />
            <StatCard
              label="Peserta unik hadir"
              value={String(dashboard.totals.uniqueAttendees)}
              hint="Minimal satu attendance valid"
              icon={ScanLine}
              tone="emerald"
            />
            <StatCard
              label="Attendance rate"
              value={formatPercent(dashboard.totals.attendanceRate)}
              hint="Confirmed registrations"
              icon={BarChart3}
              tone="amber"
            />
          </div>

          <TimelineChart
            title="Registrasi 30 hari terakhir"
            description={`Tren registrasi ${organization?.name ?? 'organisasi'} berdasarkan tanggal registrasi.`}
            points={dashboard.timeline}
          />

          <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-5">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Performa event</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Registrasi dan kehadiran per event pada filter aktif.
                  </p>
                </div>
                <Link
                  to="/app/events"
                  className="inline-flex items-center gap-1 text-sm font-medium text-brand-600 hover:text-brand-700"
                >
                  Kelola
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
              {dashboard.events.length === 0 ? (
                <EmptyState
                  icon={CalendarDays}
                  title="Belum ada event"
                  description="Buat event pertama untuk melihat metrik registrasi dan kehadiran."
                  className="m-4 border-0 bg-transparent"
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-5 py-3 font-semibold">Event</th>
                        <th className="px-5 py-3 font-semibold">Status</th>
                        <th className="px-5 py-3 font-semibold">Registrasi</th>
                        <th className="px-5 py-3 font-semibold">Hadir</th>
                        <th className="px-5 py-3 font-semibold">Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dashboard.events.map((event) => (
                        <tr key={event.id}>
                          <td className="px-5 py-3">
                            <Link
                              to={`/app/events/${event.id}`}
                              className="font-medium text-slate-900 hover:text-brand-700"
                            >
                              {event.name}
                            </Link>
                            <p className="text-xs text-slate-500">
                              {formatEventDateTime(event.startsAt, event.timezone)}
                            </p>
                          </td>
                          <td className="px-5 py-3">
                            <Badge variant={eventStatusVariant[event.status]}>
                              {eventStatusLabel[event.status]}
                            </Badge>
                          </td>
                          <td className="px-5 py-3 text-slate-700">{event.registrations}</td>
                          <td className="px-5 py-3 text-slate-700">{event.checkedIn}</td>
                          <td className="px-5 py-3 text-slate-700">
                            {formatPercent(event.attendanceRate)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card className="overflow-hidden">
              <div className="border-b border-slate-100 p-5">
                <h2 className="text-base font-semibold text-slate-900">Kehadiran per sesi</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Sesi terbaru dan tingkat kehadirannya.
                </p>
              </div>
              {dashboard.sessions.length === 0 ? (
                <EmptyState
                  icon={ScanLine}
                  title="Belum ada sesi"
                  description="Tambahkan sesi dan lakukan check-in untuk melihat metrik kehadiran."
                  className="m-4 border-0 bg-transparent"
                />
              ) : (
                <div className="divide-y divide-slate-100">
                  {dashboard.sessions.slice(0, 6).map((session) => (
                    <div key={session.id} className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium text-slate-900">{session.name}</p>
                          <p className="text-xs text-slate-500">
                            {session.eventName} ·{' '}
                            {formatEventDateTime(session.startsAt, session.timezone)}
                          </p>
                        </div>
                        <span className="text-xs font-semibold text-slate-600">
                          {formatPercent(session.attendanceRate)}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${Math.min(session.attendanceRate, 100)}%` }}
                          />
                        </div>
                        <span className="text-[11px] text-slate-500">
                          {session.checkedIn} hadir
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}
