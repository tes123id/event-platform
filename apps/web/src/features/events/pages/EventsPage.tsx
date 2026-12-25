import { useQuery } from '@tanstack/react-query';
import type { EventStatus, EventSummary, OrganizationSummary } from '@event-platform/shared';
import { EVENT_STATUSES, PERMISSION_KEYS, ROLE_KEYS } from '@event-platform/shared';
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
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { apiFetch } from '../../../lib/api';
import { useQueryFilters, useQueryNumberState, useQueryState } from '../../../lib/use-query-state';
import { useAuth } from '../../auth/AuthProvider';
import {
  eventLocationText,
  eventStatusLabel,
  eventStatusVariant,
  eventVisibilityLabel,
  formatEventDateTime,
} from '../event-utils';

type EventListStatus = EventStatus | 'active';

type CreationAccess = {
  maxActiveEvents: number | null;
  activeEventsCount: number;
  remainingActiveEvents: number | null;
};

export function EventsPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const updateFilters = useQueryFilters();
  const [statusParam] = useQueryState('status');
  const [searchParam] = useQueryState('search');
  const [page, setPage] = useQueryNumberState('page');
  const status: EventListStatus =
    statusParam === 'active' || EVENT_STATUSES.includes(statusParam as EventStatus)
      ? (statusParam as EventListStatus)
      : 'active';
  const [searchInput, setSearchInput] = useState(searchParam);

  const organizationsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => {
      const response = await apiFetch<{ items: OrganizationSummary[] }>('/organizations');
      return response.data.items;
    },
  });

  const creationAccessQuery = useQuery({
    queryKey: ['organizations', 'creation-access'],
    queryFn: async () => {
      const response = await apiFetch<{ creationAccess: CreationAccess }>(
        '/organizations/creation-access',
      );
      return response.data.creationAccess;
    },
    enabled: !user?.isSuperAdmin,
  });

  const organizations = organizationsQuery.data ?? [];
  const selectedOrganization =
    organizations.find((organization) => organization.id === searchParams.get('org')) ??
    organizations[0];
  const organizationId = selectedOrganization?.id;
  const canCreate =
    selectedOrganization?.membership?.permissions.includes(PERMISSION_KEYS.EVENT_CREATE) ?? false;
  const isOwner = selectedOrganization?.membership?.roleKey === ROLE_KEYS.ORG_OWNER;
  const creationAccess = creationAccessQuery.data;
  const activeEventLimitReached = Boolean(
    !user?.isSuperAdmin &&
    isOwner &&
    creationAccess &&
    creationAccess.maxActiveEvents !== null &&
    creationAccess.remainingActiveEvents !== null &&
    creationAccess.remainingActiveEvents <= 0,
  );
  const canCreateEvent = canCreate && Boolean(organizationId) && !activeEventLimitReached;

  const eventsQuery = useQuery({
    queryKey: ['events', organizationId, { status, searchParam, page }],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        limit: '20',
      });
      if (status) params.set('status', status);
      if (searchParam) params.set('search', searchParam);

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

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateFilters({ search: searchInput.trim(), page: null });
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
          canCreateEvent ? (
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
            <SearchableSelect
              value={status}
              onChange={(value) => {
                updateFilters({ status: value, page: null });
              }}
              options={[
                { value: 'active', label: 'Semua aktif' },
                ...EVENT_STATUSES.map((value) => ({
                  value,
                  label: eventStatusLabel[value],
                })),
              ]}
              searchPlaceholder="Cari status..."
              ariaLabel="Filter status event"
              className="w-44"
            />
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
                  className="mt-5 inline-flex cursor-pointer items-center gap-1 self-start rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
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
            canCreateEvent ? (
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
              onClick={() => setPage(Math.max(1, page - 1))}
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
              onClick={() => setPage(page + 1)}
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
