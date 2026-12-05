import type { ExportJob, ExportJobRequest } from '@event-platform/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileSpreadsheet, LoaderCircle, RefreshCw, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge, type BadgeVariant } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Input } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';

const typeLabels: Record<ExportJobRequest['type'], string> = {
  admin_report: 'Laporan platform',
  audit_log: 'Audit log',
};

const statusLabels: Record<ExportJob['status'], string> = {
  pending: 'Menunggu',
  processing: 'Diproses',
  completed: 'Selesai',
  failed: 'Gagal',
};

const statusVariants: Record<ExportJob['status'], BadgeVariant> = {
  pending: 'warning',
  processing: 'info',
  completed: 'success',
  failed: 'danger',
};

const controlClass =
  'h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20';

export function AdminExportsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [type, setType] = useState<ExportJobRequest['type']>('admin_report');
  const [format, setFormat] = useState<ExportJobRequest['format']>('csv');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [error, setError] = useState<string | null>(null);

  const jobsQuery = useQuery({
    queryKey: ['admin', 'exports'],
    queryFn: async (): Promise<ExportJob[]> => {
      const response = await apiFetch<{ items: ExportJob[] }>('/admin/exports');
      return response.data.items;
    },
    refetchInterval: (query) => {
      const items = query.state.data;
      return items?.some((job) => job.status === 'pending' || job.status === 'processing')
        ? 3000
        : false;
    },
  });

  const createMutation = useMutation({
    mutationFn: async (input: ExportJobRequest) => {
      const response = await apiFetch<{ job: ExportJob }>('/admin/exports', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      return response.data.job;
    },
    onSuccess: () => {
      toast.success('Export job dibuat dan sedang diproses.');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'exports'] });
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal membuat export job.',
      );
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createMutation.mutate({
      type,
      format,
      filters: {
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        ...(type === 'audit_log'
          ? {
              search: search.trim() || undefined,
              action: action.trim() || undefined,
              entityType: entityType.trim() || undefined,
            }
          : {}),
      },
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin Platform"
        title="Export center"
        description="Jalankan export laporan besar di background, lalu unduh setelah selesai."
        actions={<Badge variant="brand">Background export</Badge>}
      />

      <Card className="p-5">
        <form className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" onSubmit={submit}>
          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-slate-700">Jenis export</span>
            <SearchableSelect
              value={type}
              onChange={(value) => setType(value as ExportJobRequest['type'])}
              options={Object.entries(typeLabels).map(([value, label]) => ({ value, label }))}
              searchPlaceholder="Cari jenis..."
              ariaLabel="Jenis export"
            />
          </div>
          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-slate-700">Format</span>
            <SearchableSelect
              value={format}
              onChange={(value) => setFormat(value as ExportJobRequest['format'])}
              options={[
                { value: 'csv', label: 'CSV' },
                { value: 'xlsx', label: 'XLSX' },
              ]}
              searchPlaceholder="Cari format..."
              ariaLabel="Format export"
            />
          </div>
          <label className="text-xs font-medium text-slate-500">
            Dari tanggal
            <input
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
              className={`${controlClass} mt-1 block w-full`}
            />
          </label>
          <label className="text-xs font-medium text-slate-500">
            Sampai tanggal
            <input
              type="date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
              className={`${controlClass} mt-1 block w-full`}
            />
          </label>

          {type === 'audit_log' ? (
            <>
              <Input
                label="Pencarian"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Aksi, entity, aktor, organisasi"
              />
              <Input
                label="Aksi"
                value={action}
                onChange={(event) => setAction(event.target.value)}
                placeholder="event.create"
              />
              <Input
                label="Entity"
                value={entityType}
                onChange={(event) => setEntityType(event.target.value)}
                placeholder="event / user"
              />
              <div className="hidden xl:block" />
            </>
          ) : null}

          {error ? (
            <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 sm:col-span-2 xl:col-span-4">
              {error}
            </p>
          ) : null}

          <div className="flex items-end sm:col-span-2 xl:col-span-4">
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="size-4" aria-hidden="true" />
              )}
              Mulai export
            </Button>
          </div>
        </form>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Riwayat export</h2>
            <p className="mt-1 text-sm text-slate-500">
              Status diperbarui otomatis selama job masih berjalan.
            </p>
          </div>
          <Badge variant="neutral">{jobsQuery.data?.length ?? 0} job</Badge>
        </div>

        {jobsQuery.isPending ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
            <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
            Memuat export job...
          </div>
        ) : jobsQuery.isError ? (
          <div className="p-6">
            <p className="text-sm text-rose-700">Gagal memuat export job.</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => void jobsQuery.refetch()}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              Coba lagi
            </Button>
          </div>
        ) : jobsQuery.data && jobsQuery.data.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-[0.12em] text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Dibuat</th>
                  <th className="px-4 py-3 font-medium">Jenis</th>
                  <th className="px-4 py-3 font-medium">Format</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Selesai</th>
                  <th className="px-4 py-3 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {jobsQuery.data.map((job) => (
                  <tr key={job.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(job.createdAt).toLocaleString('id-ID', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700">
                      {typeLabels[job.type]}
                    </td>
                    <td className="px-4 py-3 text-xs uppercase text-slate-600">{job.format}</td>
                    <td className="px-4 py-3">
                      <Badge variant={statusVariants[job.status]}>{statusLabels[job.status]}</Badge>
                      {job.errorMessage ? (
                        <p className="mt-1 max-w-56 text-[11px] text-rose-600">
                          {job.errorMessage}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {job.completedAt
                        ? new Date(job.completedAt).toLocaleString('id-ID', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {job.status === 'completed' ? (
                        <a
                          href={`/api/v1/admin/exports/${job.id}/download`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700"
                        >
                          <Download className="size-3.5" aria-hidden="true" />
                          Unduh
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {job.status === 'failed' ? '—' : 'Menunggu...'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={FileSpreadsheet}
            title="Belum ada export"
            description="Export yang dijalankan di background akan muncul di sini."
            className="m-4 border-0 bg-transparent"
          />
        )}
      </Card>
    </div>
  );
}
