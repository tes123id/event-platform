import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EventDetail } from '@event-platform/shared';
import { PERMISSION_KEYS } from '@event-platform/shared';
import {
  ArrowLeft,
  Award,
  CalendarDays,
  Clock3,
  Copy,
  ExternalLink,
  Eye,
  IdCard,
  ListChecks,
  LoaderCircle,
  MapPin,
  Megaphone,
  Pencil,
  ScanLine,
  Settings2,
  Trash2,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';
import { AttendancePanel } from '../components/AttendancePanel';
import { AnnouncementManager } from '../components/AnnouncementManager';
import { CertificateManager } from '../components/CertificateManager';
import { InvitationCardManager } from '../components/InvitationCardManager';
import { CustomFieldManager } from '../components/CustomFieldManager';
import { ParticipantManager } from '../components/ParticipantManager';
import { SessionManager } from '../components/SessionManager';
import { StaffManager } from '../components/StaffManager';
import {
  eventLocationText,
  eventStatusLabel,
  eventStatusVariant,
  eventVisibilityLabel,
  formatEventDateTime,
} from '../event-utils';

type EventTab =
  | 'overview'
  | 'sessions'
  | 'participants'
  | 'attendance'
  | 'staff'
  | 'fields'
  | 'certificates'
  | 'invitation_cards'
  | 'announcements';

const tabLabels: Record<EventTab, string> = {
  overview: 'Overview Event',
  sessions: 'Sesi',
  participants: 'Peserta',
  attendance: 'Kehadiran',
  staff: 'Staff',
  fields: 'Custom field',
  certificates: 'Sertifikat',
  invitation_cards: 'Kartu Undangan',
  announcements: 'Pengumuman',
};

export function EventDetailPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const toast = useToast();
  const paramTab = searchParams.get('tab');
  const tab: EventTab =
    paramTab === 'sessions' ||
    paramTab === 'participants' ||
    paramTab === 'attendance' ||
    paramTab === 'staff' ||
    paramTab === 'fields' ||
    paramTab === 'certificates' ||
    paramTab === 'invitation_cards' ||
    paramTab === 'announcements' ||
    paramTab === 'overview'
      ? paramTab
      : 'overview';
  const [actionError, setActionError] = useState<string | null>(null);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [archiveDialogOpen, setArchiveDialogOpen] = useState(false);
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

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['event', eventId] });
    void queryClient.invalidateQueries({ queryKey: ['events'] });
  };

  const publishMutation = useMutation({
    mutationFn: async () => {
      await apiFetch(`/events/${eventId}/publish`, { method: 'POST' });
    },
    onSuccess: () => {
      toast.success('Event berhasil dipublish.');
      setActionError(null);
      refresh();
    },
    onError: (error) => {
      setActionError(error instanceof ApiError ? error.message : 'Gagal mempublish event.');
    },
  });

  const unpublishMutation = useMutation({
    mutationFn: async () => {
      await apiFetch(`/events/${eventId}/unpublish`, { method: 'POST' });
    },
    onSuccess: () => {
      toast.success('Event berhasil di-unpublish.');
      setActionError(null);
      refresh();
    },
    onError: (error) => {
      setActionError(error instanceof ApiError ? error.message : 'Gagal unpublish event.');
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
      setActionError(null);
      setCancelDialogOpen(false);
      refresh();
    },
    onError: (error) => {
      setActionError(error instanceof ApiError ? error.message : 'Gagal membatalkan event.');
    },
  });

  const archiveMutation = useMutation({
    mutationFn: async () => {
      await apiFetch(`/events/${eventId}/archive`, { method: 'POST' });
    },
    onSuccess: () => {
      toast.success('Event berhasil diarsipkan.');
      setActionError(null);
      setArchiveDialogOpen(false);
      refresh();
    },
    onError: (error) => {
      setActionError(error instanceof ApiError ? error.message : 'Gagal mengarsipkan event.');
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
      setActionError(null);
      setDeleteDialogOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      void queryClient.invalidateQueries({ queryKey: ['organizations'] });
      navigate('/app/events');
    },
    onError: (error) => {
      setActionError(error instanceof ApiError ? error.message : 'Gagal menghapus event.');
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
  });

  if (eventQuery.isPending) {
    return (
      <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
        <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
        Memuat event...
      </Card>
    );
  }

  if (eventQuery.isError || !eventQuery.data) {
    const message =
      eventQuery.error instanceof ApiError
        ? eventQuery.error.message
        : 'Event tidak ditemukan atau Anda tidak memiliki akses.';

    return (
      <Card className="p-6">
        <h1 className="text-lg font-semibold text-slate-900">Tidak dapat membuka event</h1>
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
  const canEdit = event.permissions.includes(PERMISSION_KEYS.EVENT_UPDATE);
  const canPublish = event.permissions.includes(PERMISSION_KEYS.EVENT_PUBLISH);
  const canArchive = event.permissions.includes(PERMISSION_KEYS.EVENT_ARCHIVE);
  const canDelete = event.permissions.includes(PERMISSION_KEYS.EVENT_DELETE);
  const canManageSessions = event.permissions.includes(PERMISSION_KEYS.SESSION_MANAGE);
  const canManageParticipants = event.permissions.includes(PERMISSION_KEYS.PARTICIPANT_MANAGE);
  const canManageAttendance = event.permissions.includes(PERMISSION_KEYS.ATTENDANCE_MANUAL);
  const canManageStaff = event.permissions.includes(PERMISSION_KEYS.STAFF_MANAGE);
  const canManageFields = event.permissions.includes(PERMISSION_KEYS.CUSTOM_FIELD_MANAGE);
  const canManageCertificates = event.permissions.includes(PERMISSION_KEYS.CERTIFICATE_MANAGE);
  const canManageInvitationCards = event.permissions.includes(
    PERMISSION_KEYS.INVITATION_CARD_MANAGE,
  );
  const canManageAnnouncements = event.permissions.includes(PERMISSION_KEYS.ANNOUNCEMENT_MANAGE);
  const canDuplicate = event.permissions.includes(PERMISSION_KEYS.EVENT_CREATE);
  const busy =
    publishMutation.isPending ||
    unpublishMutation.isPending ||
    cancelMutation.isPending ||
    archiveMutation.isPending ||
    deleteMutation.isPending ||
    duplicateMutation.isPending;

  const tabs: Array<{ id: EventTab; label: string; icon: typeof Settings2 }> = [
    { id: 'overview', label: 'Overview', icon: Settings2 },
    { id: 'sessions', label: 'Sesi', icon: CalendarDays },
    ...(canManageParticipants
      ? [{ id: 'participants' as const, label: 'Peserta', icon: Users }]
      : []),
    ...(canManageAttendance
      ? [{ id: 'attendance' as const, label: 'Kehadiran', icon: ScanLine }]
      : []),
    ...(canManageStaff ? [{ id: 'staff' as const, label: 'Staff', icon: Users }] : []),
    ...(canManageFields
      ? [{ id: 'fields' as const, label: 'Custom Fields', icon: ListChecks }]
      : []),
    ...(canManageCertificates
      ? [{ id: 'certificates' as const, label: 'Sertifikat', icon: Award }]
      : []),
    ...(canManageInvitationCards
      ? [{ id: 'invitation_cards' as const, label: 'Kartu Undangan', icon: IdCard }]
      : []),
    ...(canManageAnnouncements
      ? [{ id: 'announcements' as const, label: 'Pengumuman', icon: Megaphone }]
      : []),
  ];
  const activeTab = tabs.some((item) => item.id === tab) ? tab : 'overview';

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

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={event.categoryName ?? 'Event'}
        title={tabLabels[activeTab]}
        description={event.description || 'Belum ada deskripsi event.'}
        actions={
          activeTab === 'overview' ? (
            <div className="flex flex-wrap items-center gap-2">
              {event.visibility !== 'private' && !['draft', 'archived'].includes(event.status) ? (
                <Link
                  to={`/events/${event.slug}`}
                  target="_blank"
                  className={buttonClasses({ variant: 'secondary', size: 'sm' })}
                >
                  <ExternalLink className="size-4" aria-hidden="true" />
                  Public page
                </Link>
              ) : null}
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
              {canEdit && event.status !== 'cancelled' ? (
                <Link
                  to={`/app/events/${event.id}/edit`}
                  className={buttonClasses({ variant: 'secondary', size: 'sm' })}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  Edit
                </Link>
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
                  Batalkan
                </Button>
              ) : null}
              {canArchive && ['draft', 'completed', 'cancelled'].includes(event.status) ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setArchiveDialogOpen(true)}
                  disabled={busy}
                >
                  Arsipkan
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
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={eventStatusVariant[event.status]}>{eventStatusLabel[event.status]}</Badge>
        <Badge variant="neutral">{eventVisibilityLabel[event.visibility]}</Badge>
        <span className="text-xs text-slate-400">/{event.slug}</span>
      </div>

      {actionError ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-800">
          {actionError}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <CalendarDays className="size-4 text-brand-600" aria-hidden="true" />
            Mulai
          </div>
          <p className="mt-2 text-sm font-semibold text-slate-900">
            {formatEventDateTime(event.startsAt, event.timezone)}
          </p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Clock3 className="size-4 text-sky-600" aria-hidden="true" />
            Selesai
          </div>
          <p className="mt-2 text-sm font-semibold text-slate-900">
            {formatEventDateTime(event.endsAt, event.timezone)}
          </p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <MapPin className="size-4 text-emerald-600" aria-hidden="true" />
            Lokasi
          </div>
          <p className="mt-2 text-sm font-semibold text-slate-900">{eventLocationText(event)}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Users className="size-4 text-amber-600" aria-hidden="true" />
            Kuota
          </div>
          <p className="mt-2 text-sm font-semibold text-slate-900">
            {event.capacity ? `${event.capacity} peserta` : 'Tidak dibatasi'}
          </p>
        </Card>
      </div>

      {activeTab === 'overview' ? (
        <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
          <Card className="p-6">
            <h2 className="text-base font-semibold text-slate-900">Detail event</h2>
            <dl className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                  Penyelenggara
                </dt>
                <dd className="mt-1 text-sm text-slate-700">{event.organization.name}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                  Zona waktu
                </dt>
                <dd className="mt-1 text-sm text-slate-700">{event.timezone}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                  Registrasi
                </dt>
                <dd className="mt-1 text-sm text-slate-700">
                  {event.registrationType === 'open' ? 'Open registration' : 'Closed / manual'}
                  {' · '}
                  {event.registrationApprovalMode === 'auto_confirm'
                    ? 'Auto-confirm'
                    : 'Manual approval'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                  Periode registrasi
                </dt>
                <dd className="mt-1 text-sm text-slate-700">
                  {event.registrationOpensAt
                    ? formatEventDateTime(event.registrationOpensAt, event.timezone)
                    : 'Belum diatur'}
                  {' — '}
                  {event.registrationClosesAt
                    ? formatEventDateTime(event.registrationClosesAt, event.timezone)
                    : 'Belum diatur'}
                </dd>
              </div>
            </dl>

            {event.description ? (
              <div className="mt-6 border-t border-slate-100 pt-5">
                <h3 className="text-sm font-semibold text-slate-900">Deskripsi</h3>
                <p className="mt-2 whitespace-pre-line text-sm leading-7 text-slate-600">
                  {event.description}
                </p>
              </div>
            ) : null}
          </Card>

          <div className="space-y-4">
            <Card className="p-5">
              <h2 className="text-sm font-semibold text-slate-900">Akses Anda</h2>
              <p className="mt-2 text-sm text-slate-500">
                {event.permissions.includes(PERMISSION_KEYS.EVENT_UPDATE)
                  ? 'Anda dapat mengelola event ini.'
                  : 'Anda memiliki akses terbatas ke event ini.'}
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {event.permissions.slice(0, 6).map((permission) => (
                  <Badge key={permission} variant="neutral">
                    {permission}
                  </Badge>
                ))}
              </div>
            </Card>
            <Card className="p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <ScanLine className="size-4 text-brand-600" aria-hidden="true" />
                Operasional
              </div>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Check-in per sesi, scanner QR Flutter, dan verifikasi manual sudah aktif.
              </p>
              <Badge variant="brand" className="mt-3">
                Attendance aktif
              </Badge>
            </Card>
          </div>
        </div>
      ) : null}

      {activeTab === 'sessions' ? (
        <SessionManager event={event} canManage={canManageSessions} />
      ) : null}

      {activeTab === 'participants' && canManageParticipants ? (
        <ParticipantManager event={event} />
      ) : null}

      {activeTab === 'attendance' && canManageAttendance ? (
        <AttendancePanel key={event.id} event={event} />
      ) : null}

      {activeTab === 'staff' && canManageStaff ? (
        <StaffManager event={event} canManage={canManageStaff} />
      ) : null}

      {activeTab === 'fields' && canManageFields ? (
        <CustomFieldManager event={event} canManage={canManageFields} />
      ) : null}

      {activeTab === 'certificates' && canManageCertificates ? (
        <CertificateManager event={event} />
      ) : null}

      {activeTab === 'invitation_cards' && canManageInvitationCards ? (
        <InvitationCardManager event={event} />
      ) : null}

      {activeTab === 'announcements' && canManageAnnouncements ? (
        <AnnouncementManager event={event} />
      ) : null}

      <ConfirmDialog
        open={cancelDialogOpen}
        title="Batalkan event?"
        description="Event yang dibatalkan tidak dapat menerima registrasi atau check-in baru. Tindakan ini tercatat di audit log."
        confirmLabel="Batalkan event"
        variant="danger"
        busy={cancelMutation.isPending}
        error={cancelMutation.error instanceof ApiError ? cancelMutation.error.message : null}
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
        open={archiveDialogOpen}
        title="Arsipkan event?"
        description="Event akan dipindahkan ke arsip dan tidak dapat diubah lagi."
        confirmLabel="Arsipkan"
        busy={archiveMutation.isPending}
        error={archiveMutation.error instanceof ApiError ? archiveMutation.error.message : null}
        onClose={() => setArchiveDialogOpen(false)}
        onConfirm={() => archiveMutation.mutate()}
      />

      <ConfirmDialog
        open={deleteDialogOpen}
        title="Hapus event permanen?"
        description={`Event “${event.name}” beserta seluruh sesi, registrasi, tiket, attendance, sertifikat, dan pengumuman akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel="Hapus permanen"
        variant="danger"
        busy={deleteMutation.isPending}
        error={deleteMutation.error instanceof ApiError ? deleteMutation.error.message : null}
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
        error={duplicateMutation.error instanceof ApiError ? duplicateMutation.error.message : null}
        onClose={() => setDuplicateDialogOpen(false)}
        onConfirm={() => duplicateMutation.mutate()}
      />
    </div>
  );
}
