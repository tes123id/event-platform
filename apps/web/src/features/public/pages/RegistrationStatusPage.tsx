import { useMutation } from '@tanstack/react-query';
import type { PublicRegistrationLookupResult } from '@event-platform/shared';
import { ArrowRight, LoaderCircle, Search, Ticket } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { Input } from '../../../components/ui/Input';
import { apiFetch, ApiError } from '../../../lib/api';
import { registrationStatusVariant } from '../../events/event-utils';

export function RegistrationStatusPage() {
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [contact, setContact] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PublicRegistrationLookupResult | null>(null);

  const lookupMutation = useMutation({
    mutationFn: async () => {
      const response = await apiFetch<{ registration: PublicRegistrationLookupResult }>(
        '/public/registrations/lookup',
        {
          method: 'POST',
          body: JSON.stringify({
            registrationNumber: registrationNumber.trim(),
            contact: contact.trim(),
          }),
        },
      );
      return response.data.registration;
    },
    onSuccess: (data) => {
      setResult(data);
      setError(null);
    },
    onError: (mutationError) => {
      setResult(null);
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Registrasi tidak ditemukan.',
      );
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    lookupMutation.mutate();
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6 sm:py-16">
      <Badge variant="brand">Status registrasi</Badge>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">
        Cek status registrasi
      </h1>
      <p className="mt-2 text-sm leading-6 text-slate-500">
        Masukkan nomor registrasi dan email atau nomor telepon yang digunakan saat mendaftar.
      </p>

      <Card className="mt-6 p-6">
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Nomor registrasi"
            value={registrationNumber}
            onChange={(event) => setRegistrationNumber(event.target.value)}
            placeholder="EVENT-00001"
            required
            disabled={lookupMutation.isPending}
          />
          <Input
            label="Email atau telepon"
            value={contact}
            onChange={(event) => setContact(event.target.value)}
            placeholder="nama@email.com / 0812..."
            required
            disabled={lookupMutation.isPending}
          />
          <div className="sm:col-span-2">
            <Button type="submit" className="w-full" disabled={lookupMutation.isPending}>
              {lookupMutation.isPending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Search className="size-4" aria-hidden="true" />
              )}
              Cari Registrasi
            </Button>
          </div>
        </form>

        {error ? (
          <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
            {error}
          </p>
        ) : null}
      </Card>

      {result ? (
        <Card className="mt-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                {result.event.name}
              </p>
              <p className="mt-1 font-mono text-sm font-semibold text-slate-900">
                {result.registrationNumber}
              </p>
            </div>
            <Badge variant={registrationStatusVariant(result.status)}>{result.status}</Badge>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {result.ticketUrl ? (
              <a href={result.ticketUrl} className={buttonClasses()}>
                <Ticket className="size-4" aria-hidden="true" />
                Buka Tiket
                <ArrowRight className="size-4" aria-hidden="true" />
              </a>
            ) : null}
            <Link
              to={`/events/${result.event.slug}`}
              className={buttonClasses({ variant: 'secondary' })}
            >
              Lihat Event
            </Link>
          </div>
        </Card>
      ) : null}

      <p className="mt-6 text-center text-xs text-slate-400">
        Butuh bantuan? Hubungi penyelenggara event.
      </p>
    </div>
  );
}
