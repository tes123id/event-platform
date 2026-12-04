import { useQuery } from '@tanstack/react-query';
import type { EventCategory, EventDetail } from '@event-platform/shared';
import { ArrowLeft, LoaderCircle } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { PageHeader } from '../../../components/ui/PageHeader';
import { apiFetch, ApiError } from '../../../lib/api';
import { EventForm } from '../components/EventForm';

export function EventEditPage() {
  const { eventId } = useParams<{ eventId: string }>();

  const eventQuery = useQuery({
    queryKey: ['event', eventId],
    queryFn: async () => {
      const response = await apiFetch<{ event: EventDetail }>(`/events/${eventId}`);
      return response.data.event;
    },
    enabled: Boolean(eventId),
    retry: false,
  });

  const categoriesQuery = useQuery({
    queryKey: ['event-categories'],
    queryFn: async () => {
      const response = await apiFetch<{ items: EventCategory[] }>('/public/categories');
      return response.data.items;
    },
  });

  if (eventQuery.isPending || categoriesQuery.isPending) {
    return (
      <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
        <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
        Memuat event...
      </Card>
    );
  }

  if (eventQuery.isError || categoriesQuery.isError || !eventQuery.data || !eventId) {
    const message =
      eventQuery.error instanceof ApiError ? eventQuery.error.message : 'Event tidak dapat dimuat.';

    return (
      <Card className="p-6">
        <h1 className="text-lg font-semibold text-slate-900">Tidak dapat mengedit event</h1>
        <p className="mt-2 text-sm text-slate-500">{message}</p>
        <Link
          to="/app/events"
          className={buttonClasses({ variant: 'secondary', className: 'mt-4' })}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Kembali ke event
        </Link>
      </Card>
    );
  }

  const event = eventQuery.data;

  if (event.status === 'cancelled' || event.status === 'archived') {
    return (
      <Card className="p-6">
        <h1 className="text-lg font-semibold text-slate-900">Event tidak dapat diedit</h1>
        <p className="mt-2 text-sm text-slate-500">
          Event berstatus {event.status}. Hanya event draft, published, ongoing, atau completed yang
          dapat diubah.
        </p>
        <Link
          to={`/app/events/${event.id}`}
          className={buttonClasses({ variant: 'secondary', className: 'mt-4' })}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Kembali ke detail event
        </Link>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Event"
        title={`Edit event — ${event.name}`}
        description="Perubahan akan tercatat di audit log organisasi."
      />
      <EventForm
        mode="edit"
        organizations={[]}
        categories={categoriesQuery.data ?? []}
        initialEvent={event}
      />
    </div>
  );
}
