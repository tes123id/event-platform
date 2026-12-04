import type { EventSummary, OrganizationSummary } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, CalendarDays, ChevronRight, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PageHeader } from '../../../components/ui/PageHeader';
import { apiFetch } from '../../../lib/api';
import {
  eventStatusLabel,
  eventStatusVariant,
  formatEventDateTime,
} from '../../events/event-utils';

export function WorkspaceReportsPage() {
  const [organizationId, setOrganizationId] = useState('');

  const organizationsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => {
      const response = await apiFetch<{ items: OrganizationSummary[] }>('/organizations');
      return response.data.items;
    },
  });

  const organizations = organizationsQuery.data ?? [];
  const activeOrganizationId = organizationId || organizations[0]?.id || '';

  const eventsQuery = useQuery({
    queryKey: ['events', activeOrganizationId, 'reports-hub'],
    queryFn: async () => {
      const response = await apiFetch<{ items: EventSummary[] }>(
        `/organizations/${activeOrganizationId}/events?limit=100`,
      );
      return response.data.items;
    },
    enabled: Boolean(activeOrganizationId),
  });

  if (organizationsQuery.isPending) {
    return (
      <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        Memuat laporan...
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

  if (eventsQuery.isPending) {
    return (
      <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        Memuat event...
      </Card>
    );
  }

  const events = eventsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Laporan"
        description="Pilih event untuk membuka ringkasan registrasi, kehadiran, no-show, dan export."
        actions={
          <label className="text-xs font-medium text-slate-500">
            Organisasi
            <select
              value={activeOrganizationId}
              onChange={(eventValue) => setOrganizationId(eventValue.target.value)}
              className="mt-1 block h-10 min-w-56 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
            >
              {organizations.map((organization) => (
                <option key={organization.id} value={organization.id}>
                  {organization.name}
                </option>
              ))}
            </select>
          </label>
        }
      />

      {events.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="Belum ada event"
          description="Buat event dan tambahkan peserta untuk mulai melihat laporan."
          className="bg-white py-16"
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {events.map((event) => (
            <Link
              key={event.id}
              to={`/app/events/${event.id}/reports`}
              className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-brand-200 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <BarChart3 className="size-5" aria-hidden="true" />
                </span>
                <Badge variant={eventStatusVariant[event.status]}>
                  {eventStatusLabel[event.status]}
                </Badge>
              </div>
              <h2 className="mt-4 text-base font-semibold text-slate-900 group-hover:text-brand-700">
                {event.name}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {formatEventDateTime(event.startsAt, event.timezone)}
              </p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand-600">
                Buka laporan
                <ChevronRight className="size-4" aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
