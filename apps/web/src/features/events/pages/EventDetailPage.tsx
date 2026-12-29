import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EventDetail } from '@event-platform/shared';
import { PERMISSION_KEYS } from '@event-platform/shared';
import {
  ArrowLeft,
  Award,
  CalendarDays,
  Clock3,
  ExternalLink,
  IdCard,
  ListChecks,
  LoaderCircle,
  MapPin,
  Megaphone,
  Pencil,
  ScanLine,
  Settings2,
  Ticket,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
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
import { TicketCardManager } from '../components/TicketCardManager';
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
  | 'ticket_cards'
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
  ticket_cards: 'Tiket Peserta',
  invitation_cards: 'Kartu Undangan',
  announcements: 'Pengumuman',
};

export function EventDetailPage() {
  const { eventId } = useParams<{ eventId: string }>();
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
    paramTab === 'ticket_cards' ||
    paramTab === 'invitation_cards' ||
    paramTab === 'announcements' ||
    paramTab === 'overview'
      ? paramTab
      : 'overview';
  const [actionError, setActionError] = useState<string | null>(null);
  const [archiveDialogOpen, setArchiveDialogOpen] = useState(false);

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
  const canArchive = event.permissions.includes(PERMISSION_KEYS.EVENT_ARCHIVE);
  const canOpenEventSettings =
    canEdit ||
    canArchive ||
    event.permissions.includes(PERMISSION_KEYS.EVENT_PUBLISH) ||
    event.permissions.includes(PERMISSION_KEYS.EVENT_DELETE) ||
    event.permissions.includes(PERMISSION_KEYS.EVENT_CREATE);
  const canManageSessions = event.permissions.includes(PERMISSION_KEYS.SESSION_MANAGE);
  const canManageParticipants = event.permissions.includes(PERMISSION_KEYS.PARTICIPANT_MANAGE);
  const canManageAttendance = event.permissions.includes(PERMISSION_KEYS.ATTENDANCE_MANUAL);
  const canManageStaff = event.permissions.includes(PERMISSION_KEYS.STAFF_MANAGE);
  const canManageFields = event.permissions.includes(PERMISSION_KEYS.CUSTOM_FIELD_MANAGE);
  const canManageCertificates = event.permissions.includes(PERMISSION_KEYS.CERTIFICATE_MANAGE);
  const canManageTicketCards = event.permissions.includes(PERMISSION_KEYS.REGISTRATION_MANAGE);
  const canManageInvitationCards = event.permissions.includes(
    PERMISSION_KEYS.INVITATION_CARD_MANAGE,
  );
  const canManageAnnouncements = event.permissions.includes(PERMISSION_KEYS.ANNOUNCEMENT_MANAGE);
  const busy = archiveMutation.isPending;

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
    ...(canManageTicketCards
      ? [{ id: 'ticket_cards' as const, label: 'Tiket', icon: Ticket }]
      : []),
    ...(canManageInvitationCards
      ? [{ id: 'invitation_cards' as const, label: 'Kartu Undangan', icon: IdCard }]
      : []),
    ...(canManageAnnouncements
      ? [{ id: 'announcements' as const, label: 'Pengumuman', icon: Megaphone }]
      : []),
  ];
  const activeTab = tabs.some((item) => item.id === tab) ? tab : 'overview';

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
              {canOpenEventSettings ? (
                <Link
                  to={`/app/events/${event.id}/edit`}
                  className={buttonClasses({ variant: 'secondary', size: 'sm' })}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  Atur Event
                </Link>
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
            <EventSessionsSummary event={event} canManageSessions={canManageSessions} />
            {canManageParticipants ? <EventParticipantsSummary event={event} /> : null}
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

      {activeTab === 'ticket_cards' && canManageTicketCards ? (
        <TicketCardManager event={event} />
      ) : null}

      {activeTab === 'invitation_cards' && canManageInvitationCards ? (
        <InvitationCardManager event={event} />
      ) : null}

      {activeTab === 'announcements' && canManageAnnouncements ? (
        <AnnouncementManager event={event} />
      ) : null}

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
    </div>
  );
}

function EventSessionsSummary({
  event,
  canManageSessions,
}: {
  event: EventDetail;
  canManageSessions: boolean;
}) {
  const sessions = event.sessions;

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <CalendarDays className="size-4 text-brand-600" aria-hidden="true" />
            Sesi
          </div>
          <p className="mt-1 text-xs text-slate-500">Total sesi pada event ini</p>
        </div>
        <span className="text-2xl font-semibold leading-none text-slate-900">
          {sessions.length}
        </span>
      </div>

      {sessions.length === 0 ? (
        <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-500">
          Belum ada sesi yang dibuat.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {sessions.slice(0, 3).map((session) => (
            <li key={session.id} className="flex items-start justify-between gap-3 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-800">{session.name}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {formatEventDateTime(session.startsAt, event.timezone)}
                </p>
              </div>
              <span className="shrink-0 text-xs text-slate-500">{session.rsvpCount} RSVP</span>
            </li>
          ))}
        </ul>
      )}

      <Link
        to={`/app/events/${event.id}?tab=sessions`}
        className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'mt-4' })}
      >
        {canManageSessions ? 'Kelola sesi' : 'Lihat sesi'}
      </Link>
    </Card>
  );
}

function EventParticipantsSummary({ event }: { event: EventDetail }) {
  const participantsQuery = useQuery({
    queryKey: ['event', event.id, 'participant-counts'],
    queryFn: async () => {
      const [allResponse, confirmedResponse] = await Promise.all([
        apiFetch<{ items: unknown[] }>(
          `/events/${event.id}/participants?${new URLSearchParams({ page: '1', limit: '1' }).toString()}`,
        ),
        apiFetch<{ items: unknown[] }>(
          `/events/${event.id}/participants?${new URLSearchParams({
            page: '1',
            limit: '1',
            status: 'confirmed',
          }).toString()}`,
        ),
      ]);

      return {
        total: allResponse.meta?.total ?? 0,
        confirmed: confirmedResponse.meta?.total ?? 0,
      };
    },
  });

  return (
    <Card className="p-5">
      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <Users className="size-4 text-brand-600" aria-hidden="true" />
        Peserta
      </div>

      {participantsQuery.isPending ? (
        <div className="mt-4 flex items-center gap-2 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
          Memuat peserta...
        </div>
      ) : participantsQuery.isError ? (
        <p className="mt-3 text-sm text-slate-500">Jumlah peserta tidak dapat dimuat.</p>
      ) : (
        <>
          <p className="mt-2 text-3xl font-semibold text-slate-900">
            {participantsQuery.data.confirmed}
          </p>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            peserta terkonfirmasi dari {participantsQuery.data.total} total pendaftar
            {event.capacity ? ` · kuota ${event.capacity}` : ' · kuota tidak dibatasi'}
          </p>
        </>
      )}

      <Link
        to={`/app/events/${event.id}?tab=participants`}
        className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'mt-4' })}
      >
        Lihat peserta
      </Link>
    </Card>
  );
}
