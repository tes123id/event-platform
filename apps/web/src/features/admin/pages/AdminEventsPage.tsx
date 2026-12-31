import type { AdminEventRow, EventStatus } from '@event-platform/shared';
import { EVENT_STATUSES } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarDays,
  ExternalLink,
  Info,
  LoaderCircle,
  MoreVertical,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { apiFetch } from '../../../lib/api';
import { useQueryFilters, useQueryNumberState, useQueryState } from '../../../lib/use-query-state';
import {
  eventStatusLabel,
  eventStatusVariant,
  eventVisibilityLabel,
  formatEventDateTime,
} from '../../events/event-utils';

function isPublicPageAvailable(event: AdminEventRow) {
  return (
    event.visibility !== 'private' &&
    ['published', 'ongoing', 'completed', 'cancelled'].includes(event.status)
  );
}

export function AdminEventsPage() {
  const updateFilters = useQueryFilters();
  const [searchParam] = useQueryState('search');
  const [statusParam] = useQueryState('status');
  const [page, setPage] = useQueryNumberState('page');
  const status = EVENT_STATUSES.includes(statusParam as EventStatus)
    ? (statusParam as EventStatus)
    : '';
  const [searchInput, setSearchInput] = useState(searchParam);
  const [openMenu, setOpenMenu] = useState<{
    eventId: string;
    top: number;
    right: number;
    upward?: boolean;
  } | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (menuRef.current?.contains(target)) return;
      if ((target as HTMLElement).closest?.('[data-event-menu-trigger="true"]')) return;
      setOpenMenu(null);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpenMenu(null);
    }
    function onScroll() {
      setOpenMenu(null);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [openMenu]);

  const query = useQuery({
    queryKey: ['admin', 'events', { search: searchParam, status, page }],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (searchParam) params.set('search', searchParam);
      if (status) params.set('status', status);
      const response = await apiFetch<{ items: AdminEventRow[] }>(
        `/admin/events?${params.toString()}`,
      );
      return {
        items: response.data.items,
        meta: response.meta ?? { page, limit: 20, total: 0, totalPages: 0 },
      };
    },
  });

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateFilters({ search: searchInput.trim(), page: null });
  }

  const data = query.data;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin Platform"
        title="Event"
        description="Monitoring event seluruh organisasi: status, registrasi, dan kehadiran."
        actions={<Badge variant="brand">Monitoring aktif</Badge>}
      />

      <Card className="p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <form onSubmit={submitSearch} className="flex w-full max-w-md gap-2">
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
                placeholder="Cari event atau organisasi..."
                className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
              />
            </label>
            <Button type="submit" variant="secondary">
              Cari
            </Button>
          </form>
          <div className="flex items-center gap-2">
            <SearchableSelect
              value={status}
              onChange={(value) => updateFilters({ status: value, page: null })}
              options={[
                { value: '', label: 'Semua status' },
                ...EVENT_STATUSES.map((value) => ({
                  value,
                  label: eventStatusLabel[value],
                })),
              ]}
              searchPlaceholder="Cari status..."
              ariaLabel="Filter status event"
              className="w-40"
            />
            {status || searchParam ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  updateFilters({ status: null, search: null, page: null });
                  setSearchInput('');
                }}
              >
                Reset
              </Button>
            ) : null}
          </div>
        </div>
      </Card>

      {query.isPending ? (
        <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          Memuat event...
        </Card>
      ) : query.isError ? (
        <Card className="p-6">
          <p className="text-sm text-rose-700">Gagal memuat event.</p>
          <Button variant="secondary" className="mt-3" onClick={() => void query.refetch()}>
            <RefreshCw className="size-4" aria-hidden="true" />
            Coba lagi
          </Button>
        </Card>
      ) : data ? (
        <Card className="overflow-hidden">
          {data.items.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="Tidak ada event"
              description="Tidak ada event yang cocok dengan filter."
              className="m-4 border-0 bg-transparent"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Event</th>
                    <th className="px-4 py-3 font-semibold">Organisasi</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Jadwal</th>
                    <th className="px-4 py-3 font-semibold">Registrasi</th>
                    <th className="px-4 py-3 font-semibold">Hadir</th>
                    <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.items.map((event) => (
                    <tr key={event.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{event.name}</p>
                        <p className="text-xs text-slate-500">
                          /{event.slug} ·{' '}
                          {eventVisibilityLabel[event.visibility] ?? event.visibility}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{event.organization.name}</td>
                      <td className="px-4 py-3">
                        <Badge variant={eventStatusVariant[event.status]}>
                          {eventStatusLabel[event.status]}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {formatEventDateTime(event.startsAt, event.timezone)}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {event.registrations}
                        <span className="text-xs text-slate-400">
                          {' '}
                          ({event.confirmed} confirmed)
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{event.checkedIn}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end">
                          <button
                            type="button"
                            aria-haspopup="menu"
                            aria-expanded={openMenu?.eventId === event.id}
                            aria-label={`Aksi untuk event ${event.name}`}
                            data-event-menu-trigger="true"
                            onClick={(clickEvent) => {
                              const rect = (
                                clickEvent.currentTarget as HTMLButtonElement
                              ).getBoundingClientRect();
                              const spaceBelow = window.innerHeight - rect.bottom;
                              const openUpward = spaceBelow < 220;
                              setOpenMenu((current) =>
                                current?.eventId === event.id
                                  ? null
                                  : {
                                      eventId: event.id,
                                      top: openUpward ? rect.top - 6 : rect.bottom + 6,
                                      right: window.innerWidth - rect.right,
                                      upward: openUpward,
                                    },
                              );
                            }}
                            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                          >
                            <MoreVertical className="size-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
            <p>
              Halaman {data.meta.page} dari {Math.max(1, data.meta.totalPages)} · {data.meta.total}{' '}
              event
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                Sebelumnya
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= data.meta.totalPages}
                onClick={() => setPage(page + 1)}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {openMenu && data
        ? (() => {
            const menuEvent = data.items.find((event) => event.id === openMenu.eventId);
            if (!menuEvent) return null;
            const publicAvailable = isPublicPageAvailable(menuEvent);

            return (
              <div
                ref={menuRef}
                role="menu"
                aria-label={`Aksi event ${menuEvent.name}`}
                className="fixed z-50 min-w-60 overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
                style={
                  openMenu.upward
                    ? {
                        bottom: window.innerHeight - openMenu.top,
                        right: openMenu.right,
                        maxHeight: Math.max(160, openMenu.top - 12),
                      }
                    : {
                        top: openMenu.top,
                        right: openMenu.right,
                        maxHeight: Math.max(160, window.innerHeight - openMenu.top - 12),
                      }
                }
              >
                <div className="border-b border-slate-100 px-3 py-2">
                  <p className="truncate text-xs font-medium text-slate-900">{menuEvent.name}</p>
                  <p className="truncate text-[11px] text-slate-500">
                    {eventStatusLabel[menuEvent.status]} ·{' '}
                    {eventVisibilityLabel[menuEvent.visibility] ?? menuEvent.visibility}
                  </p>
                </div>
                <Link
                  to={`/admin/events/${menuEvent.id}`}
                  role="menuitem"
                  onClick={() => setOpenMenu(null)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                >
                  <Info className="size-4 text-slate-400" aria-hidden="true" />
                  Detail event
                </Link>
                {publicAvailable ? (
                  <a
                    href={`/events/${menuEvent.slug}`}
                    target="_blank"
                    rel="noreferrer"
                    role="menuitem"
                    onClick={() => setOpenMenu(null)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <ExternalLink className="size-4 text-slate-400" aria-hidden="true" />
                    Lihat halaman public event
                  </a>
                ) : (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      disabled
                      aria-disabled="true"
                      title="Halaman publik belum tersedia untuk event ini."
                      className="flex w-full cursor-not-allowed items-center gap-2 px-3 py-2 text-left text-sm text-slate-400"
                    >
                      <ExternalLink className="size-4" aria-hidden="true" />
                      Lihat halaman public event
                    </button>
                    <p className="px-3 pb-2 text-[11px] leading-4 text-slate-400">
                      Halaman publik tersedia setelah event dipublikasikan dan tidak bersifat
                      private.
                    </p>
                  </>
                )}
              </div>
            );
          })()
        : null}
    </div>
  );
}
