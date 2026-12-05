import type { AdminDashboardData } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, LoaderCircle, Printer, RefreshCw } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatCard } from '../../../components/ui/StatCard';
import { apiFetch, ApiError } from '../../../lib/api';
import { useQueryFilters, useQueryState } from '../../../lib/use-query-state';
import { DownloadReportButton } from '../../reports/components/DownloadReportButton';
import { TimelineChart } from '../../reports/components/TimelineChart';
import { reportDownloadUrl } from '../../reports/report-utils';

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

export function AdminReportsPage() {
  const updateFilters = useQueryFilters();
  const [appliedFrom] = useQueryState('dateFrom');
  const [appliedTo] = useQueryState('dateTo');
  const [dateFrom, setDateFrom] = useState(appliedFrom);
  const [dateTo, setDateTo] = useState(appliedTo);

  const reportQuery = useQuery({
    queryKey: ['admin', 'reports', appliedFrom, appliedTo],
    queryFn: async () => {
      const response = await apiFetch<AdminDashboardData>(
        `/admin/reports/overview${queryString({
          dateFrom: appliedFrom,
          dateTo: appliedTo,
        })}`,
      );
      return response.data;
    },
  });

  const data = reportQuery.data;
  const exportBase = '/admin/reports/export';

  function applyFilter(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    updateFilters({ dateFrom, dateTo });
  }

  function resetFilter() {
    setDateFrom('');
    setDateTo('');
    updateFilters({ dateFrom: null, dateTo: null });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin Platform"
        title="Laporan platform"
        description="Ringkasan pertumbuhan dan aktivitas seluruh platform. Export mencakup ringkasan dan data pertumbuhan."
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <DownloadReportButton
              url={reportDownloadUrl(exportBase, {
                format: 'csv',
                dateFrom: appliedFrom,
                dateTo: appliedTo,
              })}
              label="CSV"
            />
            <DownloadReportButton
              url={reportDownloadUrl(exportBase, {
                format: 'xlsx',
                dateFrom: appliedFrom,
                dateTo: appliedTo,
              })}
              label="XLSX"
              variant="primary"
            />
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer className="size-4" aria-hidden="true" />
              Cetak / PDF
            </Button>
          </div>
        }
      />

      <Card className="p-5 print:hidden">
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
            Terapkan
          </Button>
          {appliedFrom || appliedTo ? (
            <Button type="button" variant="ghost" onClick={resetFilter}>
              Reset
            </Button>
          ) : null}
          <Badge variant="neutral" className="mb-2">
            Periode pertumbuhan: {appliedFrom || '30 hari terakhir'} — {appliedTo || 'hari ini'}
          </Badge>
        </form>
      </Card>

      {reportQuery.isPending ? (
        <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          Memuat laporan...
        </Card>
      ) : reportQuery.isError ? (
        <Card className="p-8">
          <p className="text-sm text-rose-700">
            {reportQuery.error instanceof ApiError
              ? reportQuery.error.message
              : 'Gagal memuat laporan platform.'}
          </p>
          <Button variant="secondary" className="mt-4" onClick={() => void reportQuery.refetch()}>
            <RefreshCw className="size-4" aria-hidden="true" />
            Coba lagi
          </Button>
        </Card>
      ) : data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <StatCard
              label="Total pengguna"
              value={String(data.users.total)}
              hint={`${data.users.approved} approved · ${data.users.pending} pending`}
              icon={CalendarDays}
            />
            <StatCard
              label="Organisasi"
              value={String(data.organizations.total)}
              hint={`${data.organizations.active} aktif · ${data.organizations.suspended} suspended`}
              icon={CalendarDays}
              tone="sky"
            />
            <StatCard
              label="Event"
              value={String(data.events.total)}
              hint={`${data.events.active} aktif · ${data.events.completed} selesai`}
              icon={CalendarDays}
              tone="emerald"
            />
            <StatCard
              label="Registrasi"
              value={String(data.registrations.total)}
              hint={`${data.registrations.confirmed} confirmed`}
              icon={CalendarDays}
              tone="brand"
            />
            <StatCard
              label="Attendance valid"
              value={String(data.attendance.total)}
              hint="Non-revoked"
              icon={CalendarDays}
              tone="emerald"
            />
            <StatCard
              label="Peserta unik hadir"
              value={String(data.attendance.uniqueAttendees)}
              hint="Minimal satu attendance valid"
              icon={CalendarDays}
              tone="amber"
            />
          </div>

          <TimelineChart
            title="Pertumbuhan registrasi"
            description="Registrasi baru per hari pada periode filter."
            points={data.growth.map((point) => ({
              date: point.date,
              registrations: point.registrations,
            }))}
          />

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-6">
              <h2 className="text-base font-semibold text-slate-900">Status event</h2>
              <div className="mt-4 space-y-2 text-sm">
                {Object.entries({
                  Draft: data.events.draft,
                  Published: data.events.published,
                  Ongoing: data.events.ongoing,
                  Completed: data.events.completed,
                  Cancelled: data.events.cancelled,
                  Archived: data.events.archived,
                }).map(([label, value]) => (
                  <div
                    key={label}
                    className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
                  >
                    <span className="text-slate-600">{label}</span>
                    <span className="font-semibold text-slate-900">{value}</span>
                  </div>
                ))}
              </div>
            </Card>
            <Card className="p-6">
              <h2 className="text-base font-semibold text-slate-900">Status registrasi</h2>
              <div className="mt-4 space-y-2 text-sm">
                {Object.entries({
                  'Total registrasi': data.registrations.total,
                  Confirmed: data.registrations.confirmed,
                  Pending: data.registrations.pending,
                  Cancelled: data.registrations.cancelled,
                }).map(([label, value]) => (
                  <div
                    key={label}
                    className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
                  >
                    <span className="text-slate-600">{label}</span>
                    <span className="font-semibold text-slate-900">{value}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}
