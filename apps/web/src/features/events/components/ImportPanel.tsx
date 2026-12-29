import { useMutation } from '@tanstack/react-query';
import type { ImportDetail } from '@event-platform/shared';
import { CheckCircle2, Download, FileSpreadsheet, LoaderCircle, Upload, X } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiUpload, apiFetch, ApiError } from '../../../lib/api';
import { cn } from '../../../lib/cn';

interface ImportPanelProps {
  eventId: string;
  onCommitted: () => void;
  onClose: () => void;
}

const rowStatusVariant: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = {
  valid: 'success',
  imported: 'success',
  invalid: 'danger',
  duplicate: 'warning',
  skipped: 'neutral',
};

export function ImportPanel({ eventId, onCommitted, onClose }: ImportPanelProps) {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [detail, setDetail] = useState<ImportDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sendNotification, setSendNotification] = useState(true);

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!file) {
        throw new Error('Pilih file CSV atau XLSX terlebih dahulu.');
      }

      const formData = new FormData();
      formData.append('file', file);
      const response = await apiUpload<{ import: ImportDetail }>(
        `/events/${eventId}/participants/import`,
        formData,
      );
      return response.data.import;
    },
    onSuccess: (data) => {
      toast.success('File import berhasil diunggah dan divalidasi.');
      setDetail(data);
      setError(null);
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : mutationError instanceof Error
            ? mutationError.message
            : 'Gagal mengunggah file.',
      );
    },
  });

  const commitMutation = useMutation({
    mutationFn: async () => {
      if (!detail) {
        throw new Error('Belum ada import untuk di-commit.');
      }
      const response = await apiFetch<{ import: ImportDetail }>(
        `/events/${eventId}/participants/import/${detail.id}/commit`,
        {
          method: 'POST',
          body: JSON.stringify({ sendNotification }),
        },
      );
      return response.data.import;
    },
    onSuccess: (data) => {
      toast.success(
        sendNotification
          ? 'Import peserta berhasil diselesaikan dan notifikasi dikirim ke peserta yang memiliki kontak.'
          : 'Import peserta berhasil diselesaikan tanpa mengirim notifikasi.',
      );
      setDetail(data);
      setError(null);
      onCommitted();
    },
    onError: (mutationError) => {
      setError(mutationError instanceof ApiError ? mutationError.message : 'Gagal commit import.');
    },
  });

  const busy = uploadMutation.isPending || commitMutation.isPending;
  const committed = detail?.status === 'committed';

  return (
    <Card className="border-brand-100 bg-brand-50/30 p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Import peserta</h2>
          <p className="mt-1 text-sm text-slate-500">
            Unggah CSV/XLSX, tinjau error per baris, lalu commit. Email dan nomor telepon opsional.
            Import ulang tidak membuat registrasi ganda.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"
          aria-label="Tutup import"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="mt-5 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <FileSpreadsheet className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-medium text-slate-900">
                {file?.name ?? 'Pilih file peserta'}
              </p>
              <p className="text-xs text-slate-500">CSV atau XLSX, maksimal 2.000 baris.</p>
            </div>
          </div>
          <label className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <Upload className="mr-2 size-4" aria-hidden="true" />
            Pilih File
            <input
              type="file"
              accept=".csv,.xlsx"
              className="sr-only"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setDetail(null);
                setError(null);
              }}
              disabled={busy}
            />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => uploadMutation.mutate()} disabled={!file || busy}>
            {uploadMutation.isPending ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="size-4" aria-hidden="true" />
            )}
            Unggah & Preview
          </Button>
          <a
            href={`/api/v1/events/${eventId}/participants/import/template?format=xlsx`}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="size-4" aria-hidden="true" />
            Template XLSX
          </a>
          <a
            href={`/api/v1/events/${eventId}/participants/import/template?format=csv`}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="size-4" aria-hidden="true" />
            Template CSV
          </a>
        </div>
      </div>

      <label
        className={cn(
          'mt-4 flex items-start gap-3 rounded-xl border p-3 transition-colors',
          sendNotification && !committed
            ? 'border-brand-200 bg-white'
            : 'border-slate-200 bg-white/70',
          (busy || committed) && 'cursor-not-allowed opacity-70',
        )}
      >
        <input
          type="checkbox"
          checked={sendNotification}
          onChange={(event) => setSendNotification(event.target.checked)}
          disabled={busy || committed}
          className="mt-0.5 size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <span className="min-w-0">
          <span className="block text-sm font-medium text-slate-800">
            Kirim notifikasi via email/WhatsApp
          </span>
          <span className="mt-0.5 block text-xs leading-5 text-slate-500">
            {committed
              ? 'Import sudah di-commit. Pengaturan notifikasi hanya berlaku sebelum commit.'
              : 'Berlaku umum untuk seluruh batch import. Peserta dengan email atau nomor telepon akan dikirimi tiket setelah commit; peserta tanpa kontak dilewati.'}
          </span>
        </span>
      </label>

      {error ? (
        <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </p>
      ) : null}

      {detail ? (
        <div className="mt-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              { label: 'Total', value: detail.totalRows, tone: 'bg-slate-50 text-slate-700' },
              { label: 'Valid', value: detail.validRows, tone: 'bg-emerald-50 text-emerald-700' },
              { label: 'Invalid', value: detail.invalidRows, tone: 'bg-rose-50 text-rose-700' },
              {
                label: 'Duplikat',
                value: detail.duplicateRows,
                tone: 'bg-amber-50 text-amber-700',
              },
            ].map((item) => (
              <div key={item.label} className={`rounded-xl p-3 ${item.tone}`}>
                <p className="text-xs font-medium">{item.label}</p>
                <p className="mt-1 text-xl font-semibold">{item.value}</p>
              </div>
            ))}
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">Preview baris import</p>
                <p className="text-xs text-slate-500">Status: {detail.status}</p>
              </div>
              {committed ? (
                <Badge variant="success">
                  <CheckCircle2 className="size-3" aria-hidden="true" />
                  Committed
                </Badge>
              ) : (
                <Button
                  size="sm"
                  onClick={() => commitMutation.mutate()}
                  disabled={busy || detail.validRows === 0}
                >
                  {commitMutation.isPending ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : null}
                  Commit {detail.validRows} Baris
                </Button>
              )}
            </div>

            <div className="max-h-72 overflow-auto">
              <table className="min-w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Baris</th>
                    <th className="px-3 py-2 font-medium">Nama</th>
                    <th className="px-3 py-2 font-medium">Kontak</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detail.rows.slice(0, 50).map((row) => {
                    const normalized = row.normalizedData as {
                      name?: string;
                      email?: string | null;
                      phone?: string | null;
                    };
                    const contact =
                      [normalized.email, normalized.phone].filter(Boolean).join(' · ') || '—';
                    return (
                      <tr key={row.id}>
                        <td className="px-3 py-2 text-slate-500">{row.rowNumber}</td>
                        <td className="px-3 py-2 font-medium text-slate-800">
                          {normalized.name || '—'}
                        </td>
                        <td className="px-3 py-2 text-slate-500">{contact}</td>
                        <td className="px-3 py-2">
                          <Badge variant={rowStatusVariant[row.status] ?? 'neutral'}>
                            {row.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-slate-500">
                          {row.errors.length > 0 ? row.errors.join(' ') : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
