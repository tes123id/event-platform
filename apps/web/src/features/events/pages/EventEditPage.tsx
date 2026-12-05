import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EventCategory, EventDetail } from '@event-platform/shared';
import { PERMISSION_KEYS } from '@event-platform/shared';
import { ArchiveRestore, ArrowLeft, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { PageHeader } from '../../../components/ui/PageHeader';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';
import { EventForm } from '../components/EventForm';

export function EventEditPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [restoreError, setRestoreError] = useState<string | null>(null);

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

  const restoreMutation = useMutation({
    mutationFn: async (): Promise<EventDetail> => {
      const response = await apiFetch<{ event: EventDetail }>(`/events/${eventId}/unarchive`, {
        method: 'POST',
      });
      return response.data.event;
    },
    onSuccess: () => {
      toast.success('Event berhasil dikeluarkan dari arsip sebagai draft.');
      setRestoreError(null);
      void queryClient.invalidateQueries({ queryKey: ['event', eventId] });
      void queryClient.invalidateQueries({ queryKey: ['events'] });
    },
    onError: (error) => {
      setRestoreError(
        error instanceof ApiError ? error.message : 'Gagal mengeluarkan event dari arsip.',
      );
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

  if (event.status === 'archived') {
    const canRestore = event.permissions.includes(PERMISSION_KEYS.EVENT_ARCHIVE);

    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Event"
          title="Edit event"
          description="Pulihkan event dari arsip untuk dapat mengedit dan mengelolanya kembali."
        />
        <Card className="p-6">
          <span className="flex size-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <ArchiveRestore className="size-5" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-lg font-semibold text-slate-900">Event diarsipkan</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
            Event “{event.name}” berada di arsip. Setelah dipulihkan, event akan berstatus draft dan
            dapat diedit kembali.
          </p>
          {restoreError ? (
            <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              {restoreError}
            </p>
          ) : null}
          <div className="mt-5 flex flex-wrap gap-2">
            {canRestore ? (
              <Button
                onClick={() => {
                  setRestoreError(null);
                  restoreMutation.mutate();
                }}
                disabled={restoreMutation.isPending}
              >
                {restoreMutation.isPending ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ArchiveRestore className="size-4" aria-hidden="true" />
                )}
                Keluarkan dari arsip
              </Button>
            ) : null}
            <Link
              to={`/app/events/${event.id}`}
              className={buttonClasses({ variant: 'secondary' })}
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Kembali ke detail event
            </Link>
          </div>
          {!canRestore ? (
            <p className="mt-4 text-sm text-slate-500">
              Anda tidak memiliki izin untuk mengeluarkan event dari arsip.
            </p>
          ) : null}
        </Card>
      </div>
    );
  }

  if (event.status === 'cancelled') {
    return (
      <Card className="p-6">
        <h1 className="text-lg font-semibold text-slate-900">Event tidak dapat diedit</h1>
        <p className="mt-2 text-sm text-slate-500">
          Event berstatus cancelled. Event yang dibatalkan tidak dapat diubah.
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
        title="Edit event"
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
