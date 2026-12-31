import type { AdminEventDetail } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  Clock3,
  ExternalLink,
  LoaderCircle,
  MapPin,
  RefreshCw,
  Ticket,
  Users,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { PageHeader } from '../../../components/ui/PageHeader';
import { apiFetch, ApiError } from '../../../lib/api';
import {
  eventLocationLabel,
  eventLocationText,
  eventStatusLabel,
  eventStatusVariant,
  eventVisibilityLabel,
  formatEventDateTime,
} from '../../events/event-utils';

function isPublicPageAvailable(event: AdminEventDetail) {
  return (
    event.visibility !== 'private' &&
    ['published', 'ongoing', 'completed', 'cancelled'].includes(event.status)
  );
}

function formatOptionalDateTime(value: string | null, timezone: string) {
  return value ? formatEventDateTime(value, timezone) : '—';
}

export function AdminEventDetailPage() {
  const { eventId } = useParams<{ eventId: string }>();

  const eventQuery = useQuery({
    queryKey: ['admin', 'event', eventId],
    queryFn: async () => {
      const response = await apiFetch<{ event: AdminEventDetail }>(`/admin/events/${eventId}`);
      return response.data.event;
    },
    enabled: Boolean(eventId),
    retry: false,
  });

  if (eventQuery.isPending) {
    return (
      <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
        <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
        Memuat detail event...
      </Card>
    );
  }

  if (eventQuery.isError || !eventQuery.data) {
    const message =
      eventQuery.error instanceof ApiError
        ? eventQuery.error.message
        : 'Detail event tidak dapat dimuat.';

    return (
      <Card className="p-6">
        <h1 className="text-lg font-semibold text-slate-900">Tidak dapat membuka event</h1>
        <p className="mt-2 text-sm text-slate-500">{message}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link to="/admin/events" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            Kembali ke daftar event
          </Link>
          <Button variant="secondary" size="sm" onClick={() => void eventQuery.refetch()}>
            <RefreshCw className="size-4" aria-hidden="true" />
            Coba lagi
          </Button>
        </div>
      </Card>
    );
  }

  const event = eventQuery.data;
  const publicAvailable = isPublicPageAvailable(event);
  const registrationPeriod =
    event.registrationOpensAt || event.registrationClosesAt
      ? `${event.registrationOpensAt ? formatEventDateTime(event.registrationOpensAt, event.timezone) : 'Belum diatur'} — ${event.registrationClosesAt ? formatEventDateTime(event.registrationClosesAt, event.timezone) : 'Belum diatur'}`
      : 'Belum diatur';

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin Platform"
        title={event.name}
        description="Detail event (read-only) — informasi umum event."
        actions={
          <>
            <Link
              to="/admin/events"
              className={buttonClasses({ variant: 'secondary', size: 'sm' })}
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Kembali
            </Link>
            {publicAvailable ? (
              <a
                href={`/events/${event.slug}`}
                target="_blank"
                rel="noreferrer"
                className={buttonClasses({ variant: 'secondary', size: 'sm' })}
              >
                <ExternalLink className="size-4" aria-hidden="true" />
                Lihat halaman public event
              </a>
            ) : null}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={eventStatusVariant[event.status]}>{eventStatusLabel[event.status]}</Badge>
        <Badge variant="neutral">
          {eventVisibilityLabel[event.visibility] ?? event.visibility}
        </Badge>
        {event.categoryName ? <Badge variant="info">{event.categoryName}</Badge> : null}
        <span className="text-xs text-slate-400">/{event.slug}</span>
      </div>

      {event.status === 'cancelled' ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-800">
          Event ini telah dibatalkan.
          {event.cancelReason ? ` Alasan: ${event.cancelReason}` : ''}
          {event.cancelledAt ? ` (${formatEventDateTime(event.cancelledAt, event.timezone)})` : ''}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Ticket className="size-4 text-brand-600" aria-hidden="true" />
            Registrasi
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{event.registrations}</p>
          <p className="mt-1 text-xs text-slate-500">{event.confirmed} confirmed</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Users className="size-4 text-emerald-600" aria-hidden="true" />
            Hadir
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{event.checkedIn}</p>
          <p className="mt-1 text-xs text-slate-500">Peserta check-in</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <CalendarDays className="size-4 text-sky-600" aria-hidden="true" />
            Sesi
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{event.sessionCount}</p>
          <p className="mt-1 text-xs text-slate-500">Total sesi event</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Users className="size-4 text-amber-600" aria-hidden="true" />
            Kapasitas
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{event.capacity ?? '∞'}</p>
          <p className="mt-1 text-xs text-slate-500">
            {event.capacity ? 'Kuota peserta' : 'Tidak dibatasi'}
          </p>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <Card className="p-6">
          <h2 className="text-base font-semibold text-slate-900">Informasi umum</h2>
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                Penyelenggara
              </dt>
              <dd className="mt-1 text-sm text-slate-700">{event.organization.name}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                Kategori
              </dt>
              <dd className="mt-1 text-sm text-slate-700">{event.categoryName || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                Mulai
              </dt>
              <dd className="mt-1 text-sm text-slate-700">
                {formatEventDateTime(event.startsAt, event.timezone)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                Selesai
              </dt>
              <dd className="mt-1 text-sm text-slate-700">
                {formatEventDateTime(event.endsAt, event.timezone)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                Zona waktu
              </dt>
              <dd className="mt-1 text-sm text-slate-700">{event.timezone}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                Jenis lokasi
              </dt>
              <dd className="mt-1 text-sm text-slate-700">
                {eventLocationLabel[event.locationType]}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                Lokasi
              </dt>
              <dd className="mt-1 text-sm text-slate-700">{eventLocationText(event)}</dd>
            </div>
            {event.address ? (
              <div>
                <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                  Alamat
                </dt>
                <dd className="mt-1 whitespace-pre-line text-sm text-slate-700">{event.address}</dd>
              </div>
            ) : null}
            {event.onlineUrl ? (
              <div>
                <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                  Link online
                </dt>
                <dd className="mt-1 break-all text-sm text-slate-700">
                  <a
                    href={event.onlineUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-brand-600 hover:text-brand-700"
                  >
                    {event.onlineUrl}
                  </a>
                </dd>
              </div>
            ) : null}
            <div>
              <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                Registrasi
              </dt>
              <dd className="mt-1 text-sm text-slate-700">
                {event.registrationType === 'open' ? 'Open registration' : 'Closed / manual'}
                {' · '}
                {event.registrationApprovalMode === 'auto_confirm'
                  ? 'Auto-confirm'
                  : 'Manual approval'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                Periode registrasi
              </dt>
              <dd className="mt-1 text-sm text-slate-700">{registrationPeriod}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                Dipublikasikan
              </dt>
              <dd className="mt-1 text-sm text-slate-700">
                {formatOptionalDateTime(event.publishedAt, event.timezone)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                Dibuat
              </dt>
              <dd className="mt-1 text-sm text-slate-700">
                {formatEventDateTime(event.createdAt, event.timezone)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                Diperbarui
              </dt>
              <dd className="mt-1 text-sm text-slate-700">
                {formatEventDateTime(event.updatedAt, event.timezone)}
              </dd>
            </div>
          </dl>

          <div className="mt-6 border-t border-slate-100 pt-5">
            <h3 className="text-sm font-semibold text-slate-900">Deskripsi</h3>
            <p className="mt-2 whitespace-pre-line text-sm leading-7 text-slate-600">
              {event.description || 'Penyelenggara belum menambahkan deskripsi event.'}
            </p>
          </div>
        </Card>

        <div className="space-y-5">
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

          <Card className="space-y-3 p-6">
            <h2 className="text-sm font-semibold text-slate-900">Jadwal & lokasi</h2>
            <div className="flex items-start gap-2 text-sm text-slate-600">
              <Clock3 className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
              <span>
                {formatEventDateTime(event.startsAt, event.timezone)} —{' '}
                {formatEventDateTime(event.endsAt, event.timezone)}
              </span>
            </div>
            <div className="flex items-start gap-2 text-sm text-slate-600">
              <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
              <span>{eventLocationText(event)}</span>
            </div>
          </Card>

          {event.posterUrl ? (
            <Card className="p-3">
              <img
                src={event.posterUrl}
                alt={`Poster ${event.name}`}
                className="w-full rounded-xl object-contain"
              />
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
