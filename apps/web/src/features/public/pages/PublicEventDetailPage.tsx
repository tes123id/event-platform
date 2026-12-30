import { useQuery } from '@tanstack/react-query';
import type { PublicEvent } from '@event-platform/shared';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarDays,
  Clock3,
  LoaderCircle,
  Lock,
  MapPin,
  QrCode,
  Users,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { apiFetch } from '../../../lib/api';
import {
  eventLocationText,
  formatEventDate,
  formatEventDateTime,
  formatEventTime,
  registrationStatusVariant,
} from '../../events/event-utils';

export function PublicEventDetailPage() {
  const { slug } = useParams<{ slug: string }>();

  const eventQuery = useQuery({
    queryKey: ['public-event', slug],
    queryFn: async () => {
      const response = await apiFetch<{ event: PublicEvent }>(`/public/events/${slug}`);
      return response.data.event;
    },
    enabled: Boolean(slug),
    retry: false,
  });

  if (eventQuery.isPending) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
          Memuat event...
        </Card>
      </div>
    );
  }

  if (eventQuery.isError || !eventQuery.data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <Card className="p-8 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <Lock className="size-6" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-2xl font-semibold text-slate-950">Event tidak ditemukan</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            Event ini bersifat private, belum dipublish, atau sudah tidak tersedia untuk publik.
          </p>
          <Link to="/events" className={buttonClasses({ variant: 'secondary', className: 'mt-5' })}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            Kembali ke katalog
          </Link>
        </Card>
      </div>
    );
  }

  const event = eventQuery.data;
  const isCancelled = event.status === 'cancelled';
  const isCompleted = event.status === 'completed';

  return (
    <div>
      <div className="relative overflow-hidden bg-slate-950 text-white">
        {event.posterUrl ? (
          <>
            <img
              src={event.posterUrl}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full object-cover opacity-25"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/85 to-slate-950/50" />
          </>
        ) : (
          <div
            className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(99,102,241,0.45),_transparent_55%)]"
            aria-hidden="true"
          />
        )}

        <div className="relative mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
          <Link
            to="/events"
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-300 hover:text-white"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Katalog event
          </Link>

          <div
            className={
              event.posterUrl
                ? 'mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start'
                : 'mt-8'
            }
          >
            <div>
              <div className="flex flex-wrap items-center gap-2">
                {event.categoryName ? (
                  <Badge className="border-0 bg-white/10 text-brand-200 ring-white/15">
                    {event.categoryName}
                  </Badge>
                ) : null}
                {isCancelled ? <Badge variant="danger">Cancelled</Badge> : null}
                {isCompleted ? <Badge variant="info">Completed</Badge> : null}
                {!isCancelled && !isCompleted ? (
                  <Badge
                    className="border-0 bg-emerald-400/15 text-emerald-300 ring-emerald-400/20"
                    dot
                  >
                    {event.status === 'ongoing' ? 'Sedang berlangsung' : 'Akan datang'}
                  </Badge>
                ) : null}
              </div>

              <h1 className="mt-4 max-w-4xl text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl">
                {event.name}
              </h1>
              <p className="mt-3 text-sm text-slate-300">
                Diselenggarakan oleh{' '}
                <strong className="text-white">{event.organization.name}</strong>
              </p>

              <div className="mt-6 flex flex-wrap gap-x-6 gap-y-3 text-sm text-slate-300">
                <span className="inline-flex items-center gap-2">
                  <CalendarDays className="size-4 text-brand-300" aria-hidden="true" />
                  {formatEventDate(event.startsAt, event.timezone)}
                </span>
                <span className="inline-flex items-center gap-2">
                  <Clock3 className="size-4 text-brand-300" aria-hidden="true" />
                  {formatEventTime(event.startsAt, event.timezone)} –{' '}
                  {formatEventTime(event.endsAt, event.timezone)}
                </span>
                <span className="inline-flex items-center gap-2">
                  <MapPin className="size-4 text-brand-300" aria-hidden="true" />
                  {eventLocationText(event)}
                </span>
              </div>
            </div>

            {event.posterUrl ? (
              <figure className="overflow-hidden rounded-2xl border border-white/15 bg-white/5 p-2 shadow-2xl">
                <img
                  src={event.posterUrl}
                  alt={`Poster ${event.name}`}
                  className="max-h-[26rem] w-full rounded-xl object-contain"
                />
              </figure>
            ) : null}
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-4 py-10 sm:px-6 lg:grid-cols-[1.2fr_0.8fr] lg:py-14">
        <div className="space-y-6">
          {isCancelled ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-800">
              Event ini telah dibatalkan oleh penyelenggara.
            </div>
          ) : null}

          <Card className="p-6 sm:p-8">
            <h2 className="text-lg font-semibold text-slate-900">Tentang event</h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-7 text-slate-600">
              {event.description || 'Penyelenggara belum menambahkan deskripsi event.'}
            </p>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                  Kuota
                </p>
                <p className="mt-1.5 text-sm font-semibold text-slate-900">
                  {event.capacity ? `${event.capacity} peserta` : 'Tidak dibatasi'}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                  Zona waktu
                </p>
                <p className="mt-1.5 text-sm font-semibold text-slate-900">{event.timezone}</p>
              </div>
            </div>
          </Card>

          <Card className="p-6 sm:p-8">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-slate-900">Jadwal sesi</h2>
              <Badge variant="neutral">{event.sessions.length} sesi</Badge>
            </div>

            {event.sessions.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="Belum ada sesi"
                description="Penyelenggara belum menambahkan jadwal sesi untuk event ini."
                className="mt-4 border-0 bg-transparent py-8"
              />
            ) : (
              <div className="mt-4 space-y-3">
                {event.sessions.map((session) => (
                  <div key={session.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-slate-900">{session.name}</p>
                      {session.isRequired ? <Badge variant="warning">Wajib</Badge> : null}
                      {session.status === 'cancelled' ? (
                        <Badge variant="danger">Dibatalkan</Badge>
                      ) : null}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays className="size-3.5" aria-hidden="true" />
                        {formatEventDateTime(session.startsAt, event.timezone)}
                      </span>
                      {session.location ? (
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="size-3.5" aria-hidden="true" />
                          {session.location}
                        </span>
                      ) : null}
                    </div>
                    {session.description ? (
                      <p className="mt-2 text-sm leading-6 text-slate-600">{session.description}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <aside className="space-y-5">
          <Card className="p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">Registrasi</h2>
              <Badge variant={registrationStatusVariant(event.registration.state)}>
                {event.registration.state === 'waitlist'
                  ? 'Daftar tunggu'
                  : event.registration.state}
              </Badge>
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-500">{event.registration.message}</p>

            {event.registration.capacity ? (
              <div className="mt-4">
                <div className="flex justify-between text-xs text-slate-500">
                  <span>{event.registration.registeredCount} terdaftar</span>
                  <span>{event.registration.capacity} kuota</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-brand-500"
                    style={{
                      width: `${Math.min(
                        100,
                        (event.registration.registeredCount / event.registration.capacity) * 100,
                      )}%`,
                    }}
                  />
                </div>
              </div>
            ) : null}

            {event.registration.open ? (
              <Link
                to={`/events/${event.slug}/register`}
                className={buttonClasses({ size: 'lg', className: 'mt-5 w-full' })}
              >
                <QrCode className="size-4" aria-hidden="true" />
                Daftar Sekarang
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            ) : (
              <button
                type="button"
                disabled
                className={buttonClasses({
                  size: 'lg',
                  className: 'mt-5 w-full cursor-not-allowed',
                })}
              >
                <QrCode className="size-4" aria-hidden="true" />
                Registrasi tidak tersedia
              </button>
            )}
            <p className="mt-2 text-center text-xs text-slate-400">
              {event.registration.state === 'waitlist'
                ? 'Kuota penuh. Pendaftaran akan masuk daftar tunggu.'
                : event.registration.open
                  ? 'Registrasi online diproses oleh penyelenggara.'
                  : 'Ikuti informasi penyelenggara untuk pendaftaran.'}
            </p>
          </Card>

          <Card className="p-6">
            <div className="flex items-center gap-2">
              {event.organization.logoUrl ? (
                <span className="block size-8 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
                  <img
                    src={event.organization.logoUrl}
                    alt={`Logo ${event.organization.name}`}
                    className="aspect-square size-full object-contain"
                  />
                </span>
              ) : (
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                  <Building2 className="size-4" aria-hidden="true" />
                </span>
              )}
              <h2 className="text-sm font-semibold text-slate-900">Penyelenggara</h2>
            </div>
            <p className="mt-3 text-sm font-medium text-slate-900">{event.organization.name}</p>
            <p className="mt-1 text-xs text-slate-500">/{event.organization.slug}</p>
            {event.organization.contactEmail ? (
              <p className="mt-3 text-xs text-slate-500">{event.organization.contactEmail}</p>
            ) : null}
          </Card>

          <Card className="p-6">
            <div className="flex items-center gap-2">
              <Users className="size-4 text-emerald-600" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">Kehadiran</h2>
            </div>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Check-in dilakukan per sesi menggunakan QR tiket peserta. Satu QR berlaku untuk
              seluruh sesi event.
            </p>
          </Card>
        </aside>
      </div>
    </div>
  );
}
