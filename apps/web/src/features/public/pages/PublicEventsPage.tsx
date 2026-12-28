import { useQuery } from '@tanstack/react-query';
import type { EventCategory, PublicEventSummary } from '@event-platform/shared';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  MapPin,
  Search,
  Users,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { apiFetch } from '../../../lib/api';
import { useQueryFilters, useQueryNumberState, useQueryState } from '../../../lib/use-query-state';
import { eventLocationText, formatEventDateTime } from '../../events/event-utils';

export function PublicEventsPage() {
  const updateFilters = useQueryFilters();
  const [searchParam] = useQueryState('search');
  const [category] = useQueryState('category');
  const [page, setPage] = useQueryNumberState('page');
  const [searchInput, setSearchInput] = useState(searchParam);

  const categoriesQuery = useQuery({
    queryKey: ['event-categories'],
    queryFn: async () => {
      const response = await apiFetch<{ items: EventCategory[] }>('/public/categories');
      return response.data.items;
    },
  });

  const eventsQuery = useQuery({
    queryKey: ['public-events', { searchParam, category, page }],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '12' });
      if (searchParam) params.set('search', searchParam);
      if (category) params.set('category', category);

      const response = await apiFetch<{ items: PublicEventSummary[] }>(
        `/public/events?${params.toString()}`,
      );

      return {
        items: response.data.items,
        meta: response.meta ?? {
          page,
          limit: 12,
          total: response.data.items.length,
          totalPages: 1,
        },
      };
    },
  });

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateFilters({ search: searchInput.trim(), page: null });
  }

  const events = eventsQuery.data?.items ?? [];
  const meta = eventsQuery.data?.meta;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Badge variant="brand">Katalog publik</Badge>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
            Temukan event berikutnya
          </h1>
          <p className="mt-2 max-w-2xl text-base leading-7 text-slate-600">
            Event public dari berbagai organisasi. Pilih event untuk melihat jadwal, sesi, dan
            informasi registrasi.
          </p>
        </div>
        <Link
          to="/register"
          className={buttonClasses({ variant: 'secondary', className: 'whitespace-nowrap' })}
        >
          Daftar sebagai penyelenggara
        </Link>
      </div>

      <Card className="mt-8 p-4">
        <form
          onSubmit={submitSearch}
          className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_220px_auto]"
        >
          <label className="relative block">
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
              className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
            />
          </label>
          <div>
            <span className="sr-only">Kategori</span>
            <SearchableSelect
              value={category}
              onChange={(value) => {
                updateFilters({ category: value, page: null });
              }}
              options={[
                { value: '', label: 'Semua kategori' },
                ...(categoriesQuery.data ?? []).map((item) => ({
                  value: item.slug,
                  label: item.name,
                })),
              ]}
              placeholder="Semua kategori"
              searchPlaceholder="Cari kategori..."
              ariaLabel="Filter kategori"
            />
          </div>
          <button type="submit" className={buttonClasses({ className: 'h-11' })}>
            Cari
          </button>
        </form>
      </Card>

      <div className="mt-8">
        {eventsQuery.isPending ? (
          <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
            <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
            Memuat event...
          </Card>
        ) : eventsQuery.isError ? (
          <Card className="p-6 text-sm text-rose-700">
            Gagal memuat katalog event. Silakan coba lagi.
          </Card>
        ) : events.length > 0 ? (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {events.map((event) => (
              <Link key={event.id} to={`/events/${event.slug}`} className="group">
                <Card className="flex h-full flex-col overflow-hidden transition group-hover:-translate-y-0.5 group-hover:shadow-md">
                  <div className="relative h-40 overflow-hidden bg-gradient-to-br from-brand-600 via-brand-500 to-sky-400">
                    {event.posterUrl ? (
                      <img
                        src={event.posterUrl}
                        alt=""
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center">
                        <CalendarDays className="size-12 text-white/40" aria-hidden="true" />
                      </div>
                    )}
                    <div className="absolute left-3 top-3">
                      <Badge className="border-0 bg-white/90 text-brand-700 ring-0">
                        {event.categoryName ?? 'Event'}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <p className="text-xs font-medium uppercase tracking-[0.12em] text-brand-600">
                      {event.organization.name}
                    </p>
                    <h2 className="mt-1 text-lg font-semibold text-slate-900">{event.name}</h2>
                    <p className="mt-2 line-clamp-2 min-h-10 text-sm leading-5 text-slate-500">
                      {event.description || 'Informasi event akan segera hadir.'}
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
                      <p className="flex items-start gap-2">
                        <Users className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                        {event.capacity
                          ? `Kuota ${event.capacity} peserta`
                          : 'Kuota tidak dibatasi'}
                      </p>
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={CalendarDays}
            title="Belum ada event publik"
            description="Event dengan visibilitas public yang sudah dipublish akan tampil di katalog ini."
          />
        )}
      </div>

      {meta && meta.total > 0 ? (
        <div className="mt-6 flex flex-col gap-3 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>
            Menampilkan {(meta.page - 1) * meta.limit + 1}–
            {Math.min(meta.page * meta.limit, meta.total)} dari {meta.total} event
          </p>
          <div className="flex flex-wrap items-center gap-2">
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
