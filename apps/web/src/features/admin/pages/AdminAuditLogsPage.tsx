import type { AuditLogEntry, PaginationMeta } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import { Download, LoaderCircle, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PageHeader } from '../../../components/ui/PageHeader';
import { apiFetch, ApiError } from '../../../lib/api';
import { useQueryFilters, useQueryNumberState, useQueryState } from '../../../lib/use-query-state';

const controlClass =
  'h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20';

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(value));
}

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

export function AdminAuditLogsPage() {
  const updateFilters = useQueryFilters();
  const [search] = useQueryState('search');
  const [action] = useQueryState('action');
  const [entityType] = useQueryState('entityType');
  const [dateFrom] = useQueryState('dateFrom');
  const [dateTo] = useQueryState('dateTo');
  const [page, setPage] = useQueryNumberState('page');
  const [searchInput, setSearchInput] = useState(search);
  const [actionInput, setActionInput] = useState(action);
  const [entityTypeInput, setEntityTypeInput] = useState(entityType);
  const [dateFromInput, setDateFromInput] = useState(dateFrom);
  const [dateToInput, setDateToInput] = useState(dateTo);

  const auditQuery = useQuery({
    queryKey: ['admin', 'audit-logs', { search, action, entityType, dateFrom, dateTo, page }],
    queryFn: async () => {
      const response = await apiFetch<{ items: AuditLogEntry[] }>(
        `/admin/audit-logs${queryString({
          search,
          action,
          entityType,
          dateFrom,
          dateTo,
          page,
          limit: 20,
        })}`,
      );
      return {
        items: response.data.items,
        meta: response.meta as PaginationMeta,
      };
    },
  });

  function applyFilter(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    updateFilters({
      search: searchInput.trim(),
      action: actionInput.trim(),
      entityType: entityTypeInput.trim(),
      dateFrom: dateFromInput,
      dateTo: dateToInput,
      page: null,
    });
  }

  function resetFilter() {
    updateFilters({
      search: null,
      action: null,
      entityType: null,
      dateFrom: null,
      dateTo: null,
      page: null,
    });
    setSearchInput('');
    setActionInput('');
    setEntityTypeInput('');
    setDateFromInput('');
    setDateToInput('');
  }

  const data = auditQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin Platform"
        title="Audit log"
        description="Jejak aktivitas kritis: moderasi akun, organisasi, event, registrasi, QR, dan attendance. Export dibatasi maksimal 10.000 baris."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="brand" dot>
              Audit aktif
            </Badge>
            <a
              href={`/api/v1/admin/audit-logs/export${queryString({
                search,
                action,
                entityType,
                dateFrom,
                dateTo,
                format: 'csv',
              })}`}
              className={buttonClasses({ variant: 'secondary', size: 'sm' })}
            >
              <Download className="size-4" aria-hidden="true" />
              CSV
            </a>
            <a
              href={`/api/v1/admin/audit-logs/export${queryString({
                search,
                action,
                entityType,
                dateFrom,
                dateTo,
                format: 'xlsx',
              })}`}
              className={buttonClasses({ variant: 'secondary', size: 'sm' })}
            >
              <Download className="size-4" aria-hidden="true" />
              XLSX
            </a>
          </div>
        }
      />

      <Card className="p-5">
        <form
          onSubmit={applyFilter}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-6"
        >
          <label className="text-xs font-medium text-slate-500 xl:col-span-2">
            Pencarian
            <input
              type="search"
              value={searchInput}
              onChange={(eventValue) => setSearchInput(eventValue.target.value)}
              placeholder="Aksi, entity, aktor, organisasi"
              className={`${controlClass} mt-1 block w-full`}
            />
          </label>
          <label className="text-xs font-medium text-slate-500">
            Aksi
            <input
              value={actionInput}
              onChange={(eventValue) => setActionInput(eventValue.target.value)}
              placeholder="event.create"
              className={`${controlClass} mt-1 block w-full`}
            />
          </label>
          <label className="text-xs font-medium text-slate-500">
            Entity
            <input
              value={entityTypeInput}
              onChange={(eventValue) => setEntityTypeInput(eventValue.target.value)}
              placeholder="event / user"
              className={`${controlClass} mt-1 block w-full`}
            />
          </label>
          <label className="text-xs font-medium text-slate-500">
            Dari
            <input
              type="date"
              value={dateFromInput}
              onChange={(eventValue) => setDateFromInput(eventValue.target.value)}
              className={`${controlClass} mt-1 block w-full`}
            />
          </label>
          <label className="text-xs font-medium text-slate-500">
            Sampai
            <input
              type="date"
              value={dateToInput}
              onChange={(eventValue) => setDateToInput(eventValue.target.value)}
              className={`${controlClass} mt-1 block w-full`}
            />
          </label>
          <div className="flex items-end gap-2 sm:col-span-2 xl:col-span-6">
            <Button type="submit" variant="secondary">
              <Search className="size-4" aria-hidden="true" />
              Terapkan filter
            </Button>
            <Button type="button" variant="ghost" onClick={resetFilter}>
              Reset
            </Button>
          </div>
        </form>
      </Card>

      {auditQuery.isPending ? (
        <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          Memuat audit log...
        </Card>
      ) : auditQuery.isError ? (
        <Card className="p-8">
          <p className="text-sm text-rose-700">
            {auditQuery.error instanceof ApiError
              ? auditQuery.error.message
              : 'Gagal memuat audit log.'}
          </p>
          <Button variant="secondary" className="mt-4" onClick={() => void auditQuery.refetch()}>
            <RefreshCw className="size-4" aria-hidden="true" />
            Coba lagi
          </Button>
        </Card>
      ) : data ? (
        <Card className="overflow-hidden">
          {data.items.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="Tidak ada audit log"
              description="Tidak ada aktivitas yang cocok dengan filter."
              className="m-4 border-0 bg-transparent"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Waktu</th>
                    <th className="px-4 py-3 font-semibold">Aktor</th>
                    <th className="px-4 py-3 font-semibold">Aksi</th>
                    <th className="px-4 py-3 font-semibold">Entity</th>
                    <th className="px-4 py-3 font-semibold">Organisasi</th>
                    <th className="px-4 py-3 font-semibold">IP</th>
                    <th className="px-4 py-3 font-semibold">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.items.map((entry) => (
                    <tr key={entry.id}>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                        {formatDateTime(entry.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-sm text-slate-900">{entry.actor?.name ?? 'Sistem'}</p>
                        <p className="text-xs text-slate-500">{entry.actor?.email ?? '—'}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">{entry.action}</td>
                      <td className="px-4 py-3">
                        <Badge variant="neutral">{entry.entityType}</Badge>
                        <p className="mt-1 max-w-44 truncate font-mono text-[11px] text-slate-400">
                          {entry.entityId}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-600">
                        {entry.organization?.name ?? '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">
                        {entry.ip ?? '—'}
                      </td>
                      <td className="px-4 py-3">
                        <details>
                          <summary className="cursor-pointer text-xs font-medium text-brand-600 hover:text-brand-700">
                            Lihat JSON
                          </summary>
                          <pre className="mt-2 max-w-md overflow-x-auto rounded-lg bg-slate-950 p-3 text-[11px] leading-5 text-slate-200">
                            {JSON.stringify(
                              {
                                before: entry.beforeData,
                                after: entry.afterData,
                                userAgent: entry.userAgent,
                              },
                              null,
                              2,
                            )}
                          </pre>
                        </details>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
            <p className="text-xs text-slate-500">
              Halaman {data.meta.page} dari {Math.max(data.meta.totalPages, 1)} · {data.meta.total}{' '}
              audit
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
    </div>
  );
}
