import { useMutation, useQuery } from '@tanstack/react-query';
import type { EventCustomField, RegistrationDetail } from '@event-platform/shared';
import { LoaderCircle, UserPlus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { Input } from '../../../components/ui/Input';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { Textarea } from '../../../components/ui/Textarea';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';
import { cn } from '../../../lib/cn';

interface ParticipantFormProps {
  eventId: string;
  onSuccess: () => void;
  onCancel: () => void;
}

type AnswerValue = string | boolean | string[];

function isEmpty(value: AnswerValue | undefined): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

export function ParticipantForm({ eventId, onSuccess, onCancel }: ParticipantFormProps) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [institution, setInstitution] = useState('');
  const [status, setStatus] = useState<'confirmed' | 'pending'>('confirmed');
  const [sendTicket, setSendTicket] = useState(true);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [error, setError] = useState<string | null>(null);
  const hasContact = Boolean(email.trim() || phone.trim());
  const sendTicketVia = [email.trim() ? 'email' : null, phone.trim() ? 'WhatsApp' : null]
    .filter(Boolean)
    .join(' dan ');
  const sendTicketHint = !hasContact
    ? 'Isi email atau nomor telepon terlebih dahulu untuk mengaktifkan pengiriman.'
    : status === 'pending'
      ? `Notifikasi status dikirim via ${sendTicketVia} setelah peserta ditambahkan. Nonaktifkan jika peserta tidak perlu menerima notifikasi.`
      : `Tiket dikirim via ${sendTicketVia} setelah peserta ditambahkan. Nonaktifkan jika peserta tidak perlu menerima tiket.`;

  const fieldsQuery = useQuery({
    queryKey: ['event', eventId, 'custom-fields'],
    queryFn: async () => {
      const response = await apiFetch<{ items: EventCustomField[] }>(
        `/events/${eventId}/custom-fields`,
      );
      return response.data.items;
    },
  });

  const fields = (fieldsQuery.data ?? []).filter((field) => field.isActive);

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!name.trim()) {
        throw new Error('Nama peserta wajib diisi.');
      }

      for (const field of fields) {
        if (field.isRequired && isEmpty(answers[field.id])) {
          throw new Error(`Field ${field.label} wajib diisi.`);
        }
      }

      const answerPayload = fields
        .filter((field) => !isEmpty(answers[field.id]))
        .map((field) => ({
          customFieldId: field.id,
          value: answers[field.id],
        }));

      const response = await apiFetch<{ registration: RegistrationDetail }>(
        `/events/${eventId}/participants`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim() || undefined,
            phone: phone.trim() || undefined,
            institution: institution.trim() || undefined,
            status,
            sendTicket: hasContact && sendTicket,
            answers: answerPayload,
          }),
        },
      );

      return response.data.registration;
    },
    onSuccess: () => {
      toast.success('Peserta berhasil ditambahkan.');
      setError(null);
      onSuccess();
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : mutationError instanceof Error
            ? mutationError.message
            : 'Gagal menambahkan peserta.',
      );
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    createMutation.mutate();
  }

  function setAnswer(fieldId: string, value: AnswerValue) {
    setAnswers((current) => ({ ...current, [fieldId]: value }));
  }

  return (
    <Card className="border-brand-100 bg-brand-50/30 p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Tambah peserta</h2>
          <p className="mt-1 text-sm text-slate-500">
            Peserta manual akan mendapat nomor registrasi. Email dan nomor telepon opsional, QR
            hanya diterbitkan untuk status confirmed.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"
          aria-label="Tutup form peserta"
        >
          <X className="size-4" />
        </button>
      </div>

      <form onSubmit={submit} className="mt-5 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Nama lengkap"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nama peserta"
            required
            disabled={createMutation.isPending}
          />
          <Input
            label="Institusi"
            value={institution}
            onChange={(event) => setInstitution(event.target.value)}
            placeholder="Institusi / organisasi"
            disabled={createMutation.isPending}
          />
          <Input
            label="Email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="peserta@email.com"
            hint="Opsional. Dipakai untuk mengirim tiket via email."
            disabled={createMutation.isPending}
          />
          <Input
            label="Nomor telepon"
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="08123456789"
            hint="Opsional. Dipakai untuk mengirim tiket via WhatsApp."
            disabled={createMutation.isPending}
          />
          <div>
            <p className="text-sm font-medium text-slate-700">Status registrasi</p>
            <SearchableSelect
              value={status}
              onChange={(value) => setStatus(value as 'confirmed' | 'pending')}
              options={[
                { value: 'confirmed', label: 'Confirmed — terbitkan QR' },
                { value: 'pending', label: 'Pending — menunggu approval' },
              ]}
              searchPlaceholder="Cari status..."
              ariaLabel="Status registrasi"
              disabled={createMutation.isPending}
              className="mt-1.5"
            />
          </div>
        </div>

        <label
          className={cn(
            'flex items-start gap-3 rounded-xl border p-3 transition-colors',
            hasContact && sendTicket ? 'border-brand-200 bg-white' : 'border-slate-200 bg-white/70',
            (!hasContact || createMutation.isPending) && 'cursor-not-allowed opacity-70',
          )}
        >
          <input
            type="checkbox"
            checked={hasContact && sendTicket}
            onChange={(event) => setSendTicket(event.target.checked)}
            disabled={!hasContact || createMutation.isPending}
            className="mt-0.5 size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-50"
          />
          <span className="min-w-0">
            <span className="block text-sm font-medium text-slate-800">
              {status === 'pending'
                ? 'Kirim notifikasi status ke peserta'
                : 'Kirim tiket ke peserta'}
            </span>
            <span className="mt-0.5 block text-xs leading-5 text-slate-500">{sendTicketHint}</span>
          </span>
        </label>

        {fieldsQuery.isError ? (
          <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            Gagal memuat custom fields. Peserta tetap dapat ditambahkan tanpa field tambahan.
          </p>
        ) : null}

        {fields.length > 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
              Data tambahan
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {fields.map((field) => {
                const value = answers[field.id];

                if (field.fieldType === 'textarea') {
                  return (
                    <div key={field.id} className="sm:col-span-2">
                      <Textarea
                        label={`${field.label}${field.isRequired ? ' *' : ''}`}
                        value={typeof value === 'string' ? value : ''}
                        onChange={(event) => setAnswer(field.id, event.target.value)}
                        rows={3}
                        disabled={createMutation.isPending}
                      />
                    </div>
                  );
                }

                if (field.fieldType === 'select' || field.fieldType === 'radio') {
                  return (
                    <div key={field.id}>
                      <p className="text-sm font-medium text-slate-700">
                        {field.label}
                        {field.isRequired ? ' *' : ''}
                      </p>
                      <SearchableSelect
                        value={typeof value === 'string' ? value : ''}
                        onChange={(next) => setAnswer(field.id, next)}
                        options={[
                          { value: '', label: 'Pilih...' },
                          ...field.options.map((option) => ({
                            value: option,
                            label: option,
                          })),
                        ]}
                        searchPlaceholder={`Cari ${field.label.toLowerCase()}...`}
                        ariaLabel={field.label}
                        disabled={createMutation.isPending}
                        className="mt-1.5"
                      />
                    </div>
                  );
                }

                if (field.fieldType === 'checkbox') {
                  return (
                    <label key={field.id} className="flex items-start gap-2 text-sm text-slate-600">
                      <input
                        type="checkbox"
                        checked={value === true}
                        onChange={(event) => setAnswer(field.id, event.target.checked)}
                        className="mt-0.5 size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                        disabled={createMutation.isPending}
                      />
                      <span>
                        {field.label}
                        {field.isRequired ? ' *' : ''}
                      </span>
                    </label>
                  );
                }

                return (
                  <Input
                    key={field.id}
                    label={`${field.label}${field.isRequired ? ' *' : ''}`}
                    type={field.fieldType === 'email' ? 'email' : 'text'}
                    value={typeof value === 'string' ? value : ''}
                    onChange={(event) => setAnswer(field.id, event.target.value)}
                    disabled={createMutation.isPending}
                  />
                );
              })}
            </div>
          </div>
        ) : null}

        {error ? (
          <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        ) : null}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={createMutation.isPending}>
            Batal
          </Button>
          <Button type="submit" disabled={createMutation.isPending}>
            {createMutation.isPending ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <UserPlus className="size-4" aria-hidden="true" />
            )}
            Tambah Peserta
          </Button>
        </div>
      </form>
    </Card>
  );
}
