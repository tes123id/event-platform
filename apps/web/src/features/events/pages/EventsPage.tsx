import { useQuery } from '@tanstack/react-query';
import type { EventStatus, EventSummary, OrganizationSummary } from '@event-platform/shared';
import { EVENT_STATUSES } from '@event-platform/shared';
import {
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Eye,
  LoaderCircle,
  MapPin,
  Plus,
  Search,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PageHeader } from '../../../components/ui/PageHeader';
import { apiFetch } from '../../../lib/api';
import {
  eventLocationText,
  eventStatusLabel,
  eventStatusVariant,
  eventVisibilityLabel,
  formatEventDateTime,
} from '../event-utils';

export function EventsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [status, setStatus] = useState<EventStatus | ''>('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const organizationsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => {
      const response = await apiFetch<{ items: OrganizationSummary[] }>('/organizations');
      return response.data.items;
    },
  });

  const organizations = organizationsQuery.data ?? [];
  const selectedOrganization =
    organizations.find((organization) => organization.id === searchParams.get('org')) ??
    organizations[0];
  const organizationId = selectedOrganization?.id;
  const canCreate =
    selectedOrganization?.membership?.roleKey === 'org_owner' ||
    selectedOrganization?.membership?.roleKey === 'org_manager';

  const eventsQuery = useQuery({
    queryKey: ['events', organizationId, { status, search, page }],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        limit: '20',
      });
      if (status) params.set('status', status);
      if (search) params.set('search', search);

      const response = await apiFetch<{ items: EventSummary[] }>(
        `/organizations/${organizationId}/events?${params.toString()}`,
      );

      return {
        items: response.data.items,
        meta: response.meta ?? {
          page,
          limit: 20,
          total: response.data.items.length,
          totalPages: 1,
        },
      };
    },
    enabled: Boolean(organizationId),
  });

  function selectOrganization(id: string) {
    const next = new URLSearchParams(searchParams);
    next.set('org', id);
    setSearchParams(next);
    setPage(1);
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(searchInput.trim());
    setPage(1);
  }

  if (organizationsQuery.isPending) {
    return (
      <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
        <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
        Memuat organisasi...
      </Card>
    );
  }

  if (organizationsQuery.isError) {
    return (
      <Card className="p-6">
        <h1 className="text-lg font-semibold text-slate-900">Tidak dapat memuat event</h1>
        <p className="mt-2 text-sm text-slate-500">Pastikan API berjalan dan Anda sudah login.</p>
      </Card>
    );
  }

  if (organizations.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Workspace"
          title="Event"
          description="Event selalu dimiliki oleh satu organisasi. Buat organisasi terlebih dahulu."
        />
        <EmptyState
          icon={Building2}
          title="Belum ada organisasi"
          description="Buat organisasi pertama untuk mulai membuat event dan sesi."
          action={
            <Link to="/app/organizations" className={buttonClasses()}>
              Buat organisasi
            </Link>
          }
        />
      </div>
    );
  }

  const events = eventsQuery.data?.items ?? [];
  const meta = eventsQuery.data?.meta;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Event"
        description="Kelola event, sesi, visibilitas, dan pengaturan registrasi organisasi."
        actions={
          canCreate && organizationId ? (
            <Link to={`/app/events/new?org=${organizationId}`} className={buttonClasses()}>
              <Plus className="size-4" aria-hidden="true" />
              Buat Event
            </Link>
          ) : null
        }
      />

      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label className="flex items-center gap-2 text-sm text-slate-500">
              <Building2 className="size-4" aria-hidden="true" />
              <select
                value={selectedOrganization?.id ?? ''}
                onChange={(event) => selectOrganization(event.target.value)}
                className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 outline-none"
              >
                {organizations.map((organization) => (
                  <option key={organization.id} value={organization.id}>
                    {organization.name}
                  </option>
                ))}
              </select>
            </label>
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as EventStatus | '');
                setPage(1);
              }}
              className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 outline-none"
              aria-label="Filter status event"
            >
              <option value="">Semua status</option>
              {EVENT_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {eventStatusLabel[value]}
                </option>
              ))}
            </select>
          </div>

          <form onSubmit={submitSearch} className="flex w-full gap-2 lg:max-w-md">
            <label className="relative block flex-1">
              <span className="sr-only">Cari event</span>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Cari nama event..."
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
              />
            </label>
            <button type="submit" className={buttonClasses({ variant: 'secondary', size: 'md' })}>
              Cari
            </button>
          </form>
        </div>
      </Card>

      {eventsQuery.isPending ? (
        <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
          Memuat event...
        </Card>
      ) : eventsQuery.isError ? (
        <Card className="p-6">
          <p className="text-sm text-rose-700">Gagal memuat event.</p>
          <button
            type="button"
            onClick={() => void eventsQuery.refetch()}
            className="mt-3 text-sm font-semibold text-brand-600"
          >
            Coba lagi
          </button>
        </Card>
      ) : events.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {events.map((event) => (
            <Card key={event.id} className="flex flex-col overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
                <Badge variant={eventStatusVariant[event.status]}>
                  {eventStatusLabel[event.status]}
                </Badge>
                <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                  <Eye className="size-3.5" aria-hidden="true" />
                  {eventVisibilityLabel[event.visibility]}
                </span>
              </div>
              <div className="flex flex-1 flex-col p-5">
                {event.categoryName ? (
                  <p className="text-xs font-medium uppercase tracking-[0.12em] text-brand-600">
                    {event.categoryName}
                  </p>
                ) : null}
                <h2 className="mt-1 text-lg font-semibold text-slate-900">{event.name}</h2>
                <p className="mt-2 line-clamp-2 min-h-10 text-sm leading-5 text-slate-500">
                  {event.description || 'Belum ada deskripsi event.'}
                </p>
                <div className="mt-4 space-y-2 text-xs text-slate-500">
                  <p className="flex items-start gap-2">
                    <CalendarDays className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    {formatEventDateTime(event.startsAt, event.timezone)}
                  </p>
                  <p className="flex items-start gap-2">
                    <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    {eventLocationText(event)}
                  </p>
                </div>
                <Link
                  to={`/app/events/${event.id}`}
                  className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:text-brand-700"
                >
                  Buka event
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={CalendarDays}
          title="Belum ada event"
          description="Buat event pertama, tambahkan sesi, lalu publish ke halaman publik."
          action={
            canCreate && organizationId ? (
              <Link to={`/app/events/new?org=${organizationId}`} className={buttonClasses()}>
                <Plus className="size-4" aria-hidden="true" />
                Buat Event
              </Link>
            ) : null
          }
        />
      )}

      {meta && meta.total > 0 ? (
        <div className="flex flex-col gap-3 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>
            Menampilkan {(meta.page - 1) * meta.limit + 1}–
            {Math.min(meta.page * meta.limit, meta.total)} dari {meta.total} event
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || eventsQuery.isFetching}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              className={buttonClasses({ variant: 'secondary', size: 'sm' })}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              Sebelumnya
            </button>
            <span className="px-2 text-xs">
              {meta.page} / {Math.max(1, meta.totalPages)}
            </span>
            <button
              type="button"
              disabled={page >= meta.totalPages || eventsQuery.isFetching}
              onClick={() => setPage((current) => current + 1)}
              className={buttonClasses({ variant: 'secondary', size: 'sm' })}
            >
              Berikutnya
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
