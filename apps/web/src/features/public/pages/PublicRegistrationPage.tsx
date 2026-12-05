import { useMutation, useQuery } from '@tanstack/react-query';
import type {
  EventCustomField,
  PublicRegistrationForm,
  PublicRegistrationResult,
} from '@event-platform/shared';
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  LoaderCircle,
  MapPin,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { Input } from '../../../components/ui/Input';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { Textarea } from '../../../components/ui/Textarea';
import { TurnstileWidget } from '../../../components/ui/TurnstileWidget';
import { apiFetch, ApiError } from '../../../lib/api';
import { turnstileConfigured } from '../../../lib/turnstile';
import { formatEventDateTime, registrationStatusVariant } from '../../events/event-utils';

type AnswerValue = string | boolean;

function isEmptyValue(value: AnswerValue | undefined): boolean {
  if (value === undefined) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  return false;
}

function DynamicField({
  field,
  value,
  onChange,
}: {
  field: EventCustomField;
  value: AnswerValue | undefined;
  onChange: (value: AnswerValue) => void;
}) {
  if (field.fieldType === 'textarea') {
    return (
      <div className="sm:col-span-2">
        <Textarea
          label={`${field.label}${field.isRequired ? ' *' : ''}`}
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => onChange(event.target.value)}
          rows={3}
          required={field.isRequired}
        />
      </div>
    );
  }

  if (field.fieldType === 'select') {
    return (
      <div>
        <p className="text-sm font-medium text-slate-700">
          {field.label}
          {field.isRequired ? ' *' : ''}
        </p>
        <SearchableSelect
          value={typeof value === 'string' ? value : ''}
          onChange={(next) => onChange(next)}
          options={[
            { value: '', label: 'Pilih...' },
            ...field.options.map((option) => ({
              value: option,
              label: option,
            })),
          ]}
          searchPlaceholder={`Cari ${field.label.toLowerCase()}...`}
          ariaLabel={field.label}
          className="mt-1.5"
        />
      </div>
    );
  }

  if (field.fieldType === 'radio') {
    return (
      <fieldset className="sm:col-span-2">
        <legend className="text-sm font-medium text-slate-700">
          {field.label}
          {field.isRequired ? ' *' : ''}
        </legend>
        <div className="mt-2 flex flex-wrap gap-3">
          {field.options.map((option) => (
            <label
              key={option}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600"
            >
              <input
                type="radio"
                name={field.id}
                value={option}
                checked={value === option}
                onChange={() => onChange(option)}
                className="size-4 border-slate-300 text-brand-600 focus:ring-brand-500"
                required={field.isRequired}
              />
              {option}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  if (field.fieldType === 'checkbox') {
    return (
      <label className="flex items-start gap-2 text-sm text-slate-600">
        <input
          type="checkbox"
          checked={value === true}
          onChange={(event) => onChange(event.target.checked)}
          className="mt-0.5 size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          required={field.isRequired}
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
      label={`${field.label}${field.isRequired ? ' *' : ''}`}
      type={field.fieldType === 'email' ? 'email' : 'text'}
      value={typeof value === 'string' ? value : ''}
      onChange={(event) => onChange(event.target.value)}
      required={field.isRequired}
    />
  );
}

export function PublicRegistrationPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [institution, setInstitution] = useState('');
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [sessionIds, setSessionIds] = useState<string[]>([]);
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState('');
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const captchaEnabled = turnstileConfigured();

  const formQuery = useQuery({
    queryKey: ['public-registration-form', slug],
    queryFn: async () => {
      const response = await apiFetch<{ form: PublicRegistrationForm }>(
        `/public/events/${slug}/registration-form`,
      );
      return response.data.form;
    },
    enabled: Boolean(slug),
    retry: false,
  });

  const registrationMutation = useMutation({
    mutationFn: async () => {
      if (!name.trim()) {
        throw new Error('Nama wajib diisi.');
      }
      if (!email.trim()) {
        throw new Error('Email wajib diisi.');
      }
      if (!consent) {
        throw new Error('Anda harus menyetujui ketentuan dan kebijakan privasi.');
      }
      if (captchaEnabled && !captchaToken) {
        throw new Error('Selesaikan verifikasi keamanan terlebih dahulu.');
      }

      const form = formQuery.data;
      if (!form) {
        throw new Error('Form registrasi belum tersedia.');
      }

      for (const field of form.fields) {
        if (field.isRequired && isEmptyValue(answers[field.id])) {
          throw new Error(`Field ${field.label} wajib diisi.`);
        }
      }

      const answerPayload = form.fields
        .filter((field) => !isEmptyValue(answers[field.id]))
        .map((field) => ({
          customFieldId: field.id,
          value: answers[field.id],
        }));

      const response = await apiFetch<{ registration: PublicRegistrationResult }>(
        `/public/events/${slug}/register`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim(),
            phone: phone.trim() || undefined,
            institution: institution.trim() || undefined,
            answers: answerPayload,
            consentAccepted: true,
            website: website.trim() || undefined,
            captchaToken: captchaToken ?? undefined,
            sessionIds: sessionIds.length > 0 ? sessionIds : undefined,
          }),
        },
      );

      return response.data.registration;
    },
    onSuccess: (result) => {
      navigate('/registration/success', { state: { result } });
    },
    onError: (mutationError) => {
      setCaptchaToken(null);
      setCaptchaKey((current) => current + 1);
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : mutationError instanceof Error
            ? mutationError.message
            : 'Registrasi gagal. Silakan coba lagi.',
      );
    },
  });

  if (formQuery.isPending) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
          Memuat form registrasi...
        </Card>
      </div>
    );
  }

  if (formQuery.isError || !formQuery.data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <Card className="p-8 text-center">
          <h1 className="text-2xl font-semibold text-slate-950">Event tidak ditemukan</h1>
          <p className="mt-2 text-sm text-slate-500">
            {formQuery.error instanceof ApiError
              ? formQuery.error.message
              : 'Form registrasi tidak tersedia atau event tidak dapat diakses publik.'}
          </p>
          <Link to="/events" className="mt-5 inline-block text-sm font-semibold text-brand-600">
            Kembali ke katalog
          </Link>
        </Card>
      </div>
    );
  }

  const form = formQuery.data;

  if (!form.registration.open) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <Card className="p-8">
          <Badge variant={registrationStatusVariant(form.registration.state)}>
            {form.registration.state}
          </Badge>
          <h1 className="mt-4 text-2xl font-semibold text-slate-950">{form.event.name}</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">{form.registration.message}</p>
          <Link
            to={`/events/${form.event.slug}`}
            className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-brand-600"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Kembali ke detail event
          </Link>
        </Card>
      </div>
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    registrationMutation.mutate();
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <Link
        to={`/events/${form.event.slug}`}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Detail event
      </Link>

      <Card className="mt-6 overflow-hidden">
        <div className="bg-slate-950 p-6 text-white sm:p-8">
          <Badge className="border-0 bg-white/10 text-brand-200 ring-white/15">
            Registrasi peserta
          </Badge>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">
            {form.event.name}
          </h1>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="size-4 text-brand-300" aria-hidden="true" />
              {formatEventDateTime(form.event.startsAt, form.event.timezone)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-4 text-brand-300" aria-hidden="true" />
              {form.event.locationName || 'Lokasi belum diisi'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="size-4 text-brand-300" aria-hidden="true" />
              {form.registration.capacity
                ? `${form.registration.registeredCount}/${form.registration.capacity} terdaftar`
                : `${form.registration.registeredCount} terdaftar`}
            </span>
          </div>
        </div>

        <form onSubmit={submit} className="p-6 sm:p-8">
          <div className="flex items-start gap-3 rounded-xl border border-emerald-100 bg-emerald-50/60 p-4">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <p className="text-xs leading-5 text-emerald-800">
              {form.registration.message} Data Anda akan digunakan untuk kebutuhan event ini.
            </p>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <Input
              label="Nama lengkap"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Nama sesuai identitas"
              required
              disabled={registrationMutation.isPending}
            />
            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="nama@email.com"
              required
              disabled={registrationMutation.isPending}
            />
            <Input
              label="Nomor telepon"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="08123456789"
              hint="Opsional"
              disabled={registrationMutation.isPending}
            />
            <Input
              label="Institusi"
              value={institution}
              onChange={(event) => setInstitution(event.target.value)}
              placeholder="Institusi / organisasi"
              hint="Opsional"
              disabled={registrationMutation.isPending}
            />

            {form.fields.map((field) => (
              <DynamicField
                key={field.id}
                field={field}
                value={answers[field.id]}
                onChange={(value) => setAnswers((current) => ({ ...current, [field.id]: value }))}
              />
            ))}
          </div>

          <div className="sr-only" aria-hidden="true">
            <label>
              Website
              <input
                type="text"
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
                tabIndex={-1}
                autoComplete="off"
              />
            </label>
          </div>

          {form.sessionRsvpEnabled && form.sessions.length > 0 ? (
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm font-medium text-slate-800">Pilih sesi (opsional)</p>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                RSVP sesi membantu penyelenggara memperkirakan kapasitas. Anda tetap dapat check-in
                sesuai aturan event.
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {form.sessions.map((session) => {
                  const remaining =
                    session.capacity === null
                      ? null
                      : Math.max(0, session.capacity - session.rsvpCount);
                  const full = remaining === 0;
                  return (
                    <label
                      key={session.id}
                      className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-600"
                    >
                      <input
                        type="checkbox"
                        checked={sessionIds.includes(session.id)}
                        onChange={(event) =>
                          setSessionIds((current) =>
                            event.target.checked
                              ? [...current, session.id]
                              : current.filter((id) => id !== session.id),
                          )
                        }
                        disabled={full && !sessionIds.includes(session.id)}
                        className="mt-0.5 size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 disabled:opacity-50"
                      />
                      <span>
                        <span className="block font-medium text-slate-800">{session.name}</span>
                        <span className="block text-xs text-slate-500">
                          {formatEventDateTime(session.startsAt, form.event.timezone)}
                        </span>
                        <span className="mt-1 block text-[11px] text-slate-400">
                          {remaining === null
                            ? 'Tanpa batas kuota'
                            : full
                              ? 'Kuota sesi penuh'
                              : `${remaining} slot tersisa`}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ) : null}

          <label className="mt-5 flex items-start gap-2.5 text-sm leading-6 text-slate-600">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              className="mt-1 size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              required
              disabled={registrationMutation.isPending}
            />
            <span>
              Saya menyetujui{' '}
              <Link to="/terms" className="font-medium text-brand-600 hover:text-brand-700">
                Ketentuan Penggunaan
              </Link>{' '}
              dan{' '}
              <Link to="/privacy" className="font-medium text-brand-600 hover:text-brand-700">
                Kebijakan Privasi
              </Link>
              .
            </span>
          </label>

          <TurnstileWidget key={captchaKey} onToken={setCaptchaToken} />

          {error ? (
            <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm leading-6 text-rose-800">
              {error}
            </p>
          ) : null}

          <Button
            type="submit"
            size="lg"
            className="mt-6 w-full"
            disabled={
              registrationMutation.isPending ||
              !form.registration.open ||
              (captchaEnabled && !captchaToken)
            }
          >
            {registrationMutation.isPending ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="size-4" aria-hidden="true" />
            )}
            {registrationMutation.isPending ? 'Mengirim registrasi...' : 'Kirim Registrasi'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
