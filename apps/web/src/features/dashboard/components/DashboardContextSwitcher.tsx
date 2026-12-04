import type { EventSummary, OrganizationSummary } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import { Building2, CalendarDays } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { apiFetch } from '../../../lib/api';

export function DashboardContextSwitcher() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const organizationsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => {
      const response = await apiFetch<{ items: OrganizationSummary[] }>('/organizations');
      return response.data.items;
    },
  });

  const organizations = useMemo(() => organizationsQuery.data ?? [], [organizationsQuery.data]);
  const organizationId = searchParams.get('org') ?? organizations[0]?.id ?? '';
  const organization = organizations.find((item) => item.id === organizationId);

  useEffect(() => {
    if (searchParams.get('org') || !organizations[0]) {
      return;
    }

    const params = new URLSearchParams(searchParams);
    params.set('org', organizations[0].id);
    setSearchParams(params, { replace: true });
  }, [organizations, searchParams, setSearchParams]);

  const eventsQuery = useQuery({
    queryKey: ['events', organizationId, 'context-switcher'],
    queryFn: async () => {
      const response = await apiFetch<{ items: EventSummary[] }>(
        `/organizations/${organizationId}/events?limit=100`,
      );
      return response.data.items;
    },
    enabled: Boolean(organizationId),
  });

  const events = eventsQuery.data ?? [];
  const eventIdFromPath = location.pathname.match(/^\/app\/events\/([^/]+)/)?.[1];
  const eventIdFromQuery = searchParams.get('event');
  const fallbackCheckinEventId = location.pathname.startsWith('/app/check-in')
    ? events[0]?.id
    : undefined;
  const activeEventId =
    [eventIdFromPath, eventIdFromQuery, fallbackCheckinEventId].find(
      (id) => id && events.some((event) => event.id === id),
    ) ?? '';

  function changeOrganization(nextOrganizationId: string) {
    const params = new URLSearchParams(location.search);
    params.set('org', nextOrganizationId);
    params.delete('event');
    params.delete('session');
    const isEventDetail = /^\/app\/events\/[^/]+/.test(location.pathname);
    navigate(
      {
        pathname: isEventDetail ? '/app' : location.pathname,
        search: params.toString(),
      },
      { replace: false },
    );
  }

  function changeEvent(nextEventId: string) {
    if (!nextEventId) {
      return;
    }

    if (location.pathname.startsWith('/app/check-in')) {
      const params = new URLSearchParams(location.search);
      params.set('event', nextEventId);
      params.delete('session');
      navigate({ pathname: '/app/check-in', search: params.toString() });
      return;
    }

    if (location.pathname.startsWith('/app/reports')) {
      const params = new URLSearchParams(location.search);
      params.set('event', nextEventId);
      for (const key of [
        'reportTab',
        'dateFrom',
        'dateTo',
        'session',
        'attendanceSearch',
        'attendancePage',
        'reportStatus',
        'reportSearch',
        'reportPage',
      ]) {
        params.delete(key);
      }
      navigate({ pathname: '/app/reports', search: params.toString() });
      return;
    }

    navigate(`/app/events/${nextEventId}`);
  }

  return (
    <div className="hidden items-center gap-2 md:flex">
      <div className="flex items-center gap-1.5">
        <Building2 className="size-4 text-slate-400" aria-hidden="true" />
        <SearchableSelect
          value={organization?.id ?? ''}
          onChange={changeOrganization}
          options={organizations.map((item) => ({
            value: item.id,
            label: item.name,
          }))}
          placeholder="Organisasi"
          searchPlaceholder="Cari organisasi..."
          ariaLabel="Switch organisasi"
          size="sm"
          className="w-36 lg:w-44"
        />
      </div>
      <div className="flex items-center gap-1.5">
        <CalendarDays className="size-4 text-slate-400" aria-hidden="true" />
        <SearchableSelect
          value={activeEventId}
          onChange={changeEvent}
          options={events.map((event) => ({
            value: event.id,
            label: event.name,
            description: new Intl.DateTimeFormat('id-ID', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              timeZone: event.timezone,
            }).format(new Date(event.startsAt)),
          }))}
          placeholder={organizationId ? 'Pilih event' : 'Belum ada organisasi'}
          searchPlaceholder="Cari event..."
          ariaLabel="Switch event"
          size="sm"
          disabled={!organizationId}
          className="w-44 lg:w-52"
        />
      </div>
    </div>
  );
}
