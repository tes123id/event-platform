import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EventCustomField, EventDetail } from '@event-platform/shared';
import { ListChecks, LoaderCircle, Plus, Trash2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Input } from '../../../components/ui/Input';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';

interface CustomFieldManagerProps {
  event: EventDetail;
  canManage: boolean;
}

const fieldTypeLabels: Record<string, string> = {
  text: 'Text',
  email: 'Email',
  phone: 'Phone',
  textarea: 'Textarea',
  select: 'Select',
  radio: 'Radio',
  checkbox: 'Checkbox',
};

export function CustomFieldManager({ event, canManage }: CustomFieldManagerProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const writable = canManage && !['completed', 'cancelled', 'archived'].includes(event.status);
  const [formOpen, setFormOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [fieldKey, setFieldKey] = useState('');
  const [fieldType, setFieldType] = useState('text');
  const [options, setOptions] = useState('');
  const [isRequired, setIsRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<EventCustomField | null>(null);

  const fieldsQuery = useQuery({
    queryKey: ['event', event.id, 'custom-fields'],
    queryFn: async () => {
      const response = await apiFetch<{ items: EventCustomField[] }>(
        `/events/${event.id}/custom-fields`,
      );
      return response.data.items;
    },
    enabled: canManage,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['event', event.id, 'custom-fields'] });
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!label.trim() || !fieldKey.trim()) {
        throw new Error('Label dan field key wajib diisi.');
      }
      if (
        (fieldType === 'select' || fieldType === 'radio') &&
        options
          .split(',')
          .map((option) => option.trim())
          .filter(Boolean).length === 0
      ) {
        throw new Error('Field select/radio membutuhkan minimal satu opsi.');
      }

      await apiFetch(`/events/${event.id}/custom-fields`, {
        method: 'POST',
        body: JSON.stringify({
          label: label.trim(),
          fieldKey: fieldKey
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_]+/g, '_'),
          fieldType,
          options: options
            .split(',')
            .map((option) => option.trim())
            .filter(Boolean),
          isRequired,
        }),
      });
    },
    onSuccess: () => {
      toast.success('Custom field berhasil dibuat.');
      setFormOpen(false);
      setLabel('');
      setFieldKey('');
      setFieldType('text');
      setOptions('');
      setIsRequired(false);
      setError(null);
      refresh();
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : mutationError instanceof Error
            ? mutationError.message
            : 'Gagal membuat custom field.',
      );
    },
  });

  const archiveMutation = useMutation({
    mutationFn: async (fieldId: string) => {
      await apiFetch(`/events/${event.id}/custom-fields/${fieldId}`, {
        method: 'DELETE',
      });
    },
    onSuccess: () => {
      toast.success('Custom field berhasil diarsipkan.');
      setArchiveTarget(null);
      refresh();
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal mengarsipkan field.',
      );
    },
  });

  function submit(eventForm: FormEvent<HTMLFormElement>) {
    eventForm.preventDefault();
    setError(null);
    createMutation.mutate();
  }

  if (!canManage) {
    return null;
  }

  const fields = fieldsQuery.data ?? [];

  return (
    <div className="space-y-5">
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <ListChecks className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Custom fields registrasi</h2>
              <p className="mt-1 text-sm text-slate-500">
                Field ini akan tampil pada form registrasi publik dan dapat diisi oleh peserta.
              </p>
            </div>
          </div>
          {writable ? (
            <Button onClick={() => setFormOpen((open) => !open)}>
              <Plus className="size-4" aria-hidden="true" />
              Tambah Field
            </Button>
          ) : null}
        </div>

        {formOpen ? (
          <form
            onSubmit={submit}
            className="mt-5 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-900">Field baru</h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"
                aria-label="Tutup form field"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Input
                label="Label"
                value={label}
                onChange={(event) => setLabel(event.target.value)}
                placeholder="Contoh: Ukuran Kaos"
                required
                disabled={createMutation.isPending}
              />
              <Input
                label="Field key"
                value={fieldKey}
                onChange={(event) => setFieldKey(event.target.value)}
                placeholder="shirt_size"
                hint="Huruf kecil, angka, underscore."
                required
                disabled={createMutation.isPending}
              />
              <div>
                <p className="text-sm font-medium text-slate-700">Tipe field</p>
                <SearchableSelect
                  value={fieldType}
                  onChange={setFieldType}
                  options={Object.entries(fieldTypeLabels).map(([value, labelText]) => ({
                    value,
                    label: labelText,
                  }))}
                  searchPlaceholder="Cari tipe field..."
                  ariaLabel="Tipe field"
                  disabled={createMutation.isPending}
                  className="mt-1.5"
                />
              </div>
              <Input
                label="Opsi"
                value={options}
                onChange={(event) => setOptions(event.target.value)}
                placeholder="S, M, L"
                hint="Pisahkan dengan koma untuk select/radio."
                disabled={createMutation.isPending}
              />
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input
                  type="checkbox"
                  checked={isRequired}
                  onChange={(event) => setIsRequired(event.target.checked)}
                  className="size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                  disabled={createMutation.isPending}
                />
                Wajib diisi peserta
              </label>
            </div>

            {error ? (
              <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                {error}
              </p>
            ) : null}

            <div className="mt-4 flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setFormOpen(false)}
                disabled={createMutation.isPending}
              >
                Batal
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : null}
                Tambah Field
              </Button>
            </div>
          </form>
        ) : null}

        {fieldsQuery.isPending ? (
          <div className="mt-4 flex items-center gap-2 text-sm text-slate-500">
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            Memuat field...
          </div>
        ) : fields.length === 0 ? (
          <EmptyState
            icon={ListChecks}
            title="Belum ada custom field"
            description="Field tambahan seperti ukuran kaos, preferensi makan, atau pertanyaan khusus dapat ditambahkan di sini."
            className="mt-4 border-0 bg-transparent py-10"
          />
        ) : (
          <div className="mt-5 divide-y divide-slate-100 rounded-xl border border-slate-200">
            {fields.map((field) => (
              <div
                key={field.id}
                className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900">{field.label}</p>
                    <Badge variant="neutral">{fieldTypeLabels[field.fieldType]}</Badge>
                    {field.isRequired ? <Badge variant="warning">Wajib</Badge> : null}
                    {!field.isActive ? <Badge variant="neutral">Diarsipkan</Badge> : null}
                  </div>
                  <p className="mt-1 font-mono text-xs text-slate-400">{field.fieldKey}</p>
                  {field.options.length > 0 ? (
                    <p className="mt-1 text-xs text-slate-500">Opsi: {field.options.join(', ')}</p>
                  ) : null}
                </div>
                {field.isActive && writable ? (
                  <button
                    type="button"
                    onClick={() => setArchiveTarget(field)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Arsipkan
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title="Arsipkan custom field?"
        description={
          archiveTarget
            ? `Field “${archiveTarget.label}” tidak akan tampil pada form registrasi baru.`
            : undefined
        }
        confirmLabel="Arsipkan"
        variant="danger"
        busy={archiveMutation.isPending}
        error={archiveMutation.error instanceof ApiError ? archiveMutation.error.message : null}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => {
          if (archiveTarget) {
            archiveMutation.mutate(archiveTarget.id);
          }
        }}
      />
    </div>
  );
}
