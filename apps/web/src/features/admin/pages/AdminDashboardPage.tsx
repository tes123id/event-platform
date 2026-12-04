import type { AdminDashboardData } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  Server,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatCard } from '../../../components/ui/StatCard';
import { apiFetch, fetchHealth } from '../../../lib/api';
import { useQueryFilters, useQueryState } from '../../../lib/use-query-state';
import { TimelineChart } from '../../reports/components/TimelineChart';
import { formatPercent } from '../../reports/report-utils';

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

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

export function AdminDashboardPage() {
  const updateFilters = useQueryFilters();
  const [appliedFrom] = useQueryState('dateFrom');
  const [appliedTo] = useQueryState('dateTo');
  const [dateFrom, setDateFrom] = useState(appliedFrom);
  const [dateTo, setDateTo] = useState(appliedTo);

  const dashboardQuery = useQuery({
    queryKey: ['admin', 'dashboard', appliedFrom, appliedTo],
    queryFn: async (): Promise<AdminDashboardData> => {
      const response = await apiFetch<AdminDashboardData>(
        `/admin/dashboard${queryString({ dateFrom: appliedFrom, dateTo: appliedTo })}`,
      );
      return response.data;
    },
  });

  function applyFilter(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    updateFilters({ dateFrom, dateTo });
  }

  function resetFilter() {
    setDateFrom('');
    setDateTo('');
    updateFilters({ dateFrom: null, dateTo: null });
  }

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    refetchInterval: 30_000,
    retry: 1,
  });

  const data = dashboardQuery.data;
  const users = data?.users;
  const growthTotals = data?.growth.reduce(
    (total, point) => ({
      users: total.users + point.users,
      organizations: total.organizations + point.organizations,
      events: total.events + point.events,
      registrations: total.registrations + point.registrations,
    }),
    { users: 0, organizations: 0, events: 0, registrations: 0 },
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin Platform"
        title="Dashboard"
        description="Statistik platform, pertumbuhan, antrean moderasi, dan aktivitas audit terbaru."
        actions={
          <>
            <Link to="/app" className={buttonClasses({ variant: 'secondary', size: 'md' })}>
              <Building2 className="size-4" aria-hidden="true" />
              Workspace Organisasi
            </Link>
            <Link
              to="/admin/audit-logs"
              className={buttonClasses({ variant: 'secondary', size: 'md' })}
            >
              Audit log
            </Link>
            <Link to="/admin/reports" className={buttonClasses({ size: 'md' })}>
              Laporan platform
            </Link>
          </>
        }
      />

      <Card className="p-5">
        <form onSubmit={applyFilter} className="flex flex-wrap items-end gap-3">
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
            Terapkan periode
          </Button>
          {appliedFrom || appliedTo ? (
            <Button type="button" variant="ghost" onClick={resetFilter}>
              Reset
            </Button>
          ) : null}
          <p className="mb-2 text-xs text-slate-400">
            Periode pertumbuhan: {appliedFrom || '30 hari terakhir'} — {appliedTo || 'hari ini'}
          </p>
        </form>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total pengguna"
          value={users ? String(users.total) : '—'}
          hint={
            users ? `${users.approved} approved · ${users.pending} pending` : 'Semua status akun'
          }
          icon={Users}
        />
        <StatCard
          label="Menunggu approval"
          value={users ? String(users.pending) : '—'}
          hint="Antrean moderasi"
          icon={UserCheck}
          tone="amber"
        />
        <StatCard
          label="Organisasi"
          value={data ? String(data.organizations.total) : '—'}
          hint={data ? `${data.organizations.active} aktif` : 'Total organisasi terdaftar'}
          icon={Building2}
          tone="sky"
        />
        <StatCard
          label="Event aktif"
          value={data ? String(data.events.active) : '—'}
          hint={data ? `${data.events.total} total event` : 'Published + ongoing'}
          icon={CalendarDays}
          tone="emerald"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total registrasi"
          value={data ? String(data.registrations.total) : '—'}
          hint={data ? `${data.registrations.confirmed} confirmed` : 'Open + closed registration'}
          icon={Users}
          tone="brand"
        />
        <StatCard
          label="Attendance valid"
          value={data ? String(data.attendance.total) : '—'}
          hint="Attendance non-revoked"
          icon={Activity}
          tone="emerald"
        />
        <StatCard
          label="Peserta unik hadir"
          value={data ? String(data.attendance.uniqueAttendees) : '—'}
          hint={
            data && data.registrations.confirmed > 0
              ? `${formatPercent((data.attendance.uniqueAttendees / data.registrations.confirmed) * 100)} dari confirmed`
              : 'Belum ada confirmed'
          }
          icon={CheckCircle2}
          tone="sky"
        />
        <StatCard
          label="Kategori event"
          value={data ? String(data.categories.total) : '—'}
          hint="Katalog platform"
          icon={CalendarDays}
          tone="amber"
        />
      </div>

      <TimelineChart
        title="Registrasi platform"
        description="Registrasi baru per hari pada periode filter."
        points={
          data?.growth.map((point) => ({
            date: point.date,
            registrations: point.registrations,
          })) ?? []
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Pengguna baru"
          value={growthTotals ? String(growthTotals.users) : '—'}
          hint="periode filter"
          icon={Users}
          tone="brand"
        />
        <StatCard
          label="Organisasi baru"
          value={growthTotals ? String(growthTotals.organizations) : '—'}
          hint="periode filter"
          icon={Building2}
          tone="sky"
        />
        <StatCard
          label="Event baru"
          value={growthTotals ? String(growthTotals.events) : '—'}
          hint="periode filter"
          icon={CalendarDays}
          tone="emerald"
        />
        <StatCard
          label="Registrasi baru"
          value={growthTotals ? String(growthTotals.registrations) : '—'}
          hint="periode filter"
          icon={Activity}
          tone="amber"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <Card className="p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Antrean moderasi</h2>
              <p className="mt-1 text-sm text-slate-500">
                Pengajuan akun penyelenggara yang menunggu keputusan.
              </p>
            </div>
            <Badge variant={users?.pending ? 'warning' : 'success'} dot>
              {users ? `${users.pending} pending` : 'Memuat'}
            </Badge>
          </div>

          {users?.pending ? (
            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-medium text-amber-900">
                {users.pending} akun menunggu persetujuan
              </p>
              <p className="mt-1 text-xs leading-5 text-amber-700">
                Tinjau pengajuan, lalu approve/reject dengan alasan yang tercatat.
              </p>
              <Link
                to="/admin/users?status=pending"
                className={buttonClasses({ size: 'sm', className: 'mt-3' })}
              >
                Buka antrean
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <div className="mt-4">
              <EmptyState
                icon={UserCheck}
                title="Antrean bersih"
                description="Tidak ada pengajuan akun yang menunggu keputusan saat ini."
                className="py-10"
              />
            </div>
          )}
        </Card>

        <Card className="p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Kesehatan layanan</h2>
              <p className="mt-1 text-sm text-slate-500">Health check API dan database.</p>
            </div>
            <Badge
              variant={
                healthQuery.isPending ? 'warning' : healthQuery.isError ? 'danger' : 'success'
              }
              dot
            >
              {healthQuery.isPending ? 'Memeriksa' : healthQuery.isError ? 'Offline' : 'Online'}
            </Badge>
          </div>

          <div className="mt-5 space-y-3">
            <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-4">
              <Server className="size-4 text-brand-600" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-xs text-slate-500">Service</p>
                <p className="truncate text-sm font-medium text-slate-900">
                  {healthQuery.data?.service ?? 'event-platform-api'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-4">
              <Activity className="size-4 text-emerald-600" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-xs text-slate-500">Uptime</p>
                <p className="text-sm font-medium text-slate-900">
                  {healthQuery.data ? `${healthQuery.data.uptimeSeconds} detik` : '—'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-4">
              <ShieldCheck className="size-4 text-sky-600" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-xs text-slate-500">Kontrol akses</p>
                <p className="text-sm font-medium text-slate-900">RBAC seed aktif</p>
              </div>
              <CheckCircle2 className="size-4 text-emerald-500" aria-hidden="true" />
            </div>
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Aktivitas platform terbaru</h2>
            <p className="mt-1 text-sm text-slate-500">
              Audit moderasi, event, registrasi, dan attendance terbaru.
            </p>
          </div>
          <Link
            to="/admin/audit-logs"
            className="inline-flex items-center gap-1 text-sm font-medium text-brand-600 hover:text-brand-700"
          >
            Lihat semua
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
        {!data || data.recentAudit.length === 0 ? (
          <EmptyState
            icon={Activity}
            title="Belum ada aktivitas"
            description="Audit akan muncul setelah ada aktivitas platform."
            className="m-4 border-0 bg-transparent"
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {data.recentAudit.map((entry) => (
              <div key={entry.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
                <div>
                  <p className="text-sm font-medium text-slate-900">{entry.action}</p>
                  <p className="text-xs text-slate-500">
                    {entry.actor?.name ?? 'Sistem'} · {entry.organization?.name ?? 'Platform'} ·{' '}
                    {entry.entityType}
                  </p>
                </div>
                <p className="text-xs text-slate-400">{formatDateTime(entry.createdAt)}</p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
