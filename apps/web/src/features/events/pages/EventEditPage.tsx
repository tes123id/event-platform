import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EventCategory, EventDetail } from '@event-platform/shared';
import { PERMISSION_KEYS } from '@event-platform/shared';
import { ArchiveRestore, ArrowLeft, Copy, Eye, LoaderCircle, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';
import { EventForm } from '../components/EventForm';

function errorMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

export function EventEditPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);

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

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['event', eventId] });
    void queryClient.invalidateQueries({ queryKey: ['events'] });
  };

  const restoreMutation = useMutation({
    mutationFn: async (): Promise<EventDetail> => {
      const response = await apiFetch<{ event: EventDetail }>(`/events/${eventId}/unarchive`, {
        method: 'POST',
      });
      return response.data.event;
    },
    onSuccess: () => {
      toast.success('Event berhasil dikeluarkan dari arsip sebagai draft.');
      refresh();
    },
    onError: (error) => {
      toast.error(
        errorMessage(error, 'Gagal mengeluarkan event dari arsip.'),
        'Gagal memulihkan event',
      );
    },
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      await apiFetch(`/events/${eventId}/publish`, { method: 'POST' });
    },
    onSuccess: () => {
      toast.success('Event berhasil dipublish.');
      refresh();
    },
    onError: (error) => {
      toast.error(errorMessage(error, 'Gagal mempublish event.'), 'Gagal mempublish event');
    },
  });

  const unpublishMutation = useMutation({
    mutationFn: async () => {
      await apiFetch(`/events/${eventId}/unpublish`, { method: 'POST' });
    },
    onSuccess: () => {
      toast.success('Event berhasil di-unpublish.');
      refresh();
    },
    onError: (error) => {
      toast.error(errorMessage(error, 'Gagal unpublish event.'), 'Gagal unpublish event');
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (reason: string) => {
      await apiFetch(`/events/${eventId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
    },
    onSuccess: () => {
      toast.success('Event berhasil dibatalkan.');
      setCancelDialogOpen(false);
      refresh();
    },
    onError: (error) => {
      toast.error(errorMessage(error, 'Gagal membatalkan event.'), 'Gagal membatalkan event');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (reason: string) => {
      await apiFetch(`/events/${eventId}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason }),
      });
    },
    onSuccess: () => {
      toast.success('Event berhasil dihapus permanen.');
      setDeleteDialogOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      void queryClient.invalidateQueries({ queryKey: ['organizations'] });
      navigate('/app/events');
    },
    onError: (error) => {
      toast.error(errorMessage(error, 'Gagal menghapus event.'), 'Gagal menghapus event');
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: async (): Promise<EventDetail> => {
      const response = await apiFetch<{ event: EventDetail }>(`/events/${eventId}/duplicate`, {
        method: 'POST',
      });
      return response.data.event;
    },
    onSuccess: (event) => {
      toast.success('Event berhasil diduplikasi.');
      setDuplicateDialogOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      navigate(`/app/events/${event.id}`);
    },
    onError: (error) => {
      toast.error(errorMessage(error, 'Gagal menduplikasi event.'), 'Gagal menduplikasi event');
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
        <h1 className="text-lg font-semibold text-slate-900">Tidak dapat mengatur event</h1>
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
  const canUpdate = event.permissions.includes(PERMISSION_KEYS.EVENT_UPDATE);
  const canPublish = event.permissions.includes(PERMISSION_KEYS.EVENT_PUBLISH);
  const canDelete = event.permissions.includes(PERMISSION_KEYS.EVENT_DELETE);
  const canDuplicate = event.permissions.includes(PERMISSION_KEYS.EVENT_CREATE);
  const canRestore = event.permissions.includes(PERMISSION_KEYS.EVENT_ARCHIVE);
  const busy =
    publishMutation.isPending ||
    unpublishMutation.isPending ||
    cancelMutation.isPending ||
    deleteMutation.isPending ||
    duplicateMutation.isPending;

  function deleteEvent(reason: string | undefined) {
    if (!reason || reason.trim().length < 3) {
      return;
    }
    deleteMutation.mutate(reason.trim());
  }

  function cancelEvent(reason: string | undefined) {
    if (!reason || reason.trim().length < 3) {
      return;
    }
    cancelMutation.mutate(reason.trim());
  }

  const headerActions = (
    <div className="flex flex-wrap items-center gap-2">
      {canDuplicate ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setDuplicateDialogOpen(true)}
          disabled={busy}
        >
          <Copy className="size-4" aria-hidden="true" />
          Duplikasi
        </Button>
      ) : null}
      {canPublish && event.status === 'draft' ? (
        <Button size="sm" onClick={() => publishMutation.mutate()} disabled={busy}>
          {publishMutation.isPending ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Eye className="size-4" aria-hidden="true" />
          )}
          Publish
        </Button>
      ) : null}
      {canPublish && event.status === 'published' ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => unpublishMutation.mutate()}
          disabled={busy}
        >
          {unpublishMutation.isPending ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : null}
          Unpublish
        </Button>
      ) : null}
      {canPublish && (event.status === 'published' || event.status === 'ongoing') ? (
        <Button
          variant="danger"
          size="sm"
          onClick={() => setCancelDialogOpen(true)}
          disabled={busy}
        >
          Batalkan Event
        </Button>
      ) : null}
      {canDelete ? (
        <Button
          variant="danger"
          size="sm"
          onClick={() => setDeleteDialogOpen(true)}
          disabled={busy}
        >
          <Trash2 className="size-4" aria-hidden="true" />
          Hapus
        </Button>
      ) : null}
    </div>
  );

  const description =
    event.status === 'archived'
      ? 'Pulihkan event dari arsip untuk dapat mengatur informasi dan pengaturannya kembali.'
      : event.status === 'cancelled'
        ? 'Event berstatus dibatalkan. Formulir tidak dapat diubah, tetapi tindakan lain masih tersedia.'
        : 'Kelola informasi, jadwal, dan pengaturan registrasi event. Perubahan akan tercatat di audit log organisasi.';

  const content =
    event.status === 'archived' ? (
      <Card className="p-6">
        <span className="flex size-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
          <ArchiveRestore className="size-5" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-lg font-semibold text-slate-900">Event diarsipkan</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
          Event “{event.name}” berada di arsip. Setelah dipulihkan, event akan berstatus draft dan
          dapat diatur kembali.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          {canRestore ? (
            <Button
              onClick={() => {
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
          <Link to={`/app/events/${event.id}`} className={buttonClasses({ variant: 'secondary' })}>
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
    ) : event.status === 'cancelled' ? (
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
    ) : !canUpdate ? (
      <Card className="p-6">
        <h1 className="text-lg font-semibold text-slate-900">Formulir tidak dapat diubah</h1>
        <p className="mt-2 text-sm text-slate-500">
          Anda tidak memiliki izin untuk mengubah informasi event. Tindakan lain yang tersedia tetap
          dapat digunakan dari halaman ini.
        </p>
        <Link
          to={`/app/events/${event.id}`}
          className={buttonClasses({ variant: 'secondary', className: 'mt-4' })}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Kembali ke detail event
        </Link>
      </Card>
    ) : (
      <EventForm
        mode="edit"
        organizations={[]}
        categories={categoriesQuery.data ?? []}
        initialEvent={event}
      />
    );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Event"
        title="Atur Event"
        description={description}
        actions={headerActions}
      />

      {content}

      <ConfirmDialog
        open={cancelDialogOpen}
        title="Batalkan event?"
        description="Event yang dibatalkan tidak dapat menerima registrasi atau check-in baru. Tindakan ini tercatat di audit log."
        confirmLabel="Batalkan event"
        variant="danger"
        busy={cancelMutation.isPending}
        reason={{
          label: 'Alasan pembatalan',
          placeholder: 'Jelaskan alasan pembatalan (minimal 3 karakter)...',
          required: true,
          minLength: 3,
        }}
        onClose={() => setCancelDialogOpen(false)}
        onConfirm={cancelEvent}
      />

      <ConfirmDialog
        open={deleteDialogOpen}
        title="Hapus event permanen?"
        description={`Event “${event.name}” beserta seluruh sesi, registrasi, tiket, attendance, sertifikat, dan pengumuman akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel="Hapus permanen"
        variant="danger"
        busy={deleteMutation.isPending}
        reason={{
          label: 'Alasan menghapus event',
          placeholder: 'Jelaskan alasan penghapusan (minimal 3 karakter)...',
          required: true,
          minLength: 3,
        }}
        onClose={() => setDeleteDialogOpen(false)}
        onConfirm={deleteEvent}
      />

      <ConfirmDialog
        open={duplicateDialogOpen}
        title="Duplikasi event?"
        description="Event akan diduplikasi sebagai draft baru, termasuk sesi, custom field, dan pengaturan registrasi. Peserta, staff, dan riwayat attendance tidak disalin."
        confirmLabel="Duplikasi"
        busy={duplicateMutation.isPending}
        onClose={() => setDuplicateDialogOpen(false)}
        onConfirm={() => duplicateMutation.mutate()}
      />
    </div>
  );
}
