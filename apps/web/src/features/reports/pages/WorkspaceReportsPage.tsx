import type { EventDetail, EventSummary, OrganizationSummary } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, CalendarDays, LoaderCircle, Printer, RefreshCw } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { apiFetch, ApiError } from '../../../lib/api';
import { useQueryState } from '../../../lib/use-query-state';
import {
  eventStatusLabel,
  eventStatusVariant,
  formatEventDateTime,
} from '../../events/event-utils';
import { EventReportsPanel } from '../components/EventReportsPanel';

export function WorkspaceReportsPage() {
  const navigate = useNavigate();
  const [organizationParam, setOrganizationParam] = useQueryState('org');
  const [eventParam] = useQueryState('event');

  const organizationsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => {
      const response = await apiFetch<{ items: OrganizationSummary[] }>('/organizations');
      return response.data.items;
    },
  });

  const organizations = organizationsQuery.data ?? [];
  const activeOrganizationId = organizationParam || organizations[0]?.id || '';

  const eventsQuery = useQuery({
    queryKey: ['events', activeOrganizationId, 'reports-picker'],
    queryFn: async () => {
      const response = await apiFetch<{ items: EventSummary[] }>(
        `/organizations/${activeOrganizationId}/events?limit=100`,
      );
      return response.data.items;
    },
    enabled: Boolean(activeOrganizationId) && !eventParam,
  });

  const eventQuery = useQuery({
    queryKey: ['event', eventParam],
    queryFn: async () => {
      const response = await apiFetch<{ event: EventDetail }>(`/events/${eventParam}`);
      return response.data.event;
    },
    enabled: Boolean(eventParam),
    retry: false,
  });

  useEffect(() => {
    const event = eventQuery.data;
    if (event && organizationParam !== event.organization.id) {
      setOrganizationParam(event.organization.id);
    }
  }, [eventQuery.data, organizationParam, setOrganizationParam]);

  function chooseEvent(eventId: string) {
    if (!eventId) {
      return;
    }
    const params = new URLSearchParams({ event: eventId });
    if (activeOrganizationId) {
      params.set('org', activeOrganizationId);
    }
    navigate({ pathname: '/app/reports', search: params.toString() });
  }

  function clearEvent() {
    const params = new URLSearchParams();
    if (activeOrganizationId) {
      params.set('org', activeOrganizationId);
    }
    navigate({
      pathname: '/app/reports',
      search: params.toString(),
    });
  }

  if (eventParam) {
    if (eventQuery.isPending) {
      return (
        <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          Memuat laporan event...
        </Card>
      );
    }

    if (eventQuery.isError || !eventQuery.data) {
      return (
        <div className="space-y-6">
          <PageHeader
            eyebrow="Workspace"
            title="Laporan event"
            description="Event tidak dapat dibuka atau Anda tidak memiliki akses."
          />
          <Card className="p-6">
            <p className="text-sm text-rose-700">
              {eventQuery.error instanceof ApiError
                ? eventQuery.error.message
                : 'Event tidak ditemukan.'}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={clearEvent}>
                Pilih event lain
              </Button>
              <Button variant="secondary" onClick={() => void eventQuery.refetch()}>
                <RefreshCw className="size-4" aria-hidden="true" />
                Coba lagi
              </Button>
            </div>
          </Card>
        </div>
      );
    }

    const event = eventQuery.data;

    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Laporan event"
          title="Laporan"
          description={`${formatEventDateTime(event.startsAt, event.timezone)} · ${event.organization.name}`}
          actions={
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <Badge variant={eventStatusVariant[event.status]}>
                {eventStatusLabel[event.status]}
              </Badge>
              <Link
                to={`/app/events/${event.id}`}
                className={buttonClasses({ variant: 'secondary', size: 'md' })}
              >
                Detail event
              </Link>
              <Button variant="secondary" onClick={() => window.print()}>
                <Printer className="size-4" aria-hidden="true" />
                Cetak / PDF
              </Button>
            </div>
          }
        />
        <EventReportsPanel key={event.id} event={event} />
      </div>
    );
  }

  if (organizationsQuery.isPending || (activeOrganizationId && eventsQuery.isPending)) {
    return (
      <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        Memuat event...
      </Card>
    );
  }

  if (organizations.length === 0) {
    return (
      <EmptyState
        icon={BarChart3}
        title="Belum ada organisasi"
        description="Laporan event akan tersedia setelah organisasi dibuat."
        className="bg-white py-16"
      />
    );
  }

  const events = eventsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Laporan"
        description="Pilih event untuk langsung membuka laporan registrasi, kehadiran, dan no-show."
      />

      <Card className="p-6">
        {events.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title="Belum ada event pada organisasi ini"
            description="Buat event terlebih dahulu atau pilih organisasi lain dari switcher di topbar."
            className="border-0 bg-transparent py-10"
          />
        ) : (
          <div className="mx-auto max-w-xl text-center">
            <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
              <BarChart3 className="size-6" aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-lg font-semibold text-slate-900">
              Pilih event yang ingin dilihat laporannya
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Event yang dipilih di sini juga akan menjadi konteks aktif di topbar.
            </p>

            <div className="mt-5 text-left">
              <p className="text-xs font-medium text-slate-500">Organisasi</p>
              <SearchableSelect
                value={activeOrganizationId}
                onChange={setOrganizationParam}
                options={organizations.map((organization) => ({
                  value: organization.id,
                  label: organization.name,
                }))}
                placeholder="Pilih organisasi"
                searchPlaceholder="Cari organisasi..."
                ariaLabel="Pilih organisasi laporan"
                className="mt-1"
              />

              <p className="mt-3 text-xs font-medium text-slate-500">Event</p>
              <SearchableSelect
                value=""
                onChange={chooseEvent}
                options={events.map((event) => ({
                  value: event.id,
                  label: event.name,
                  description: `${eventStatusLabel[event.status]} · ${formatEventDateTime(event.startsAt, event.timezone)}`,
                }))}
                placeholder="Pilih event"
                searchPlaceholder="Cari event..."
                ariaLabel="Pilih event laporan"
                className="mt-1"
              />
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
