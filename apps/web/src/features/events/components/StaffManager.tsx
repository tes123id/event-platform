import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  EventDetail,
  EventStaffMember,
  EventStaffRoleKey,
  OrganizationMember,
} from '@event-platform/shared';
import { EVENT_STAFF_ROLE_KEYS } from '@event-platform/shared';
import { LoaderCircle, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';
import { eventRoleLabel, formatEventDateTime } from '../event-utils';

interface StaffManagerProps {
  event: EventDetail;
  canManage: boolean;
}

export function StaffManager({ event, canManage }: StaffManagerProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const writable = canManage && !['completed', 'cancelled', 'archived'].includes(event.status);
  const [userId, setUserId] = useState('');
  const [roleKey, setRoleKey] = useState<EventStaffRoleKey>('event_staff');
  const [allSessions, setAllSessions] = useState(true);
  const [sessionIds, setSessionIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<EventStaffMember | null>(null);

  const activeSessions = event.sessions.filter((session) => session.status !== 'archived');

  const staffQuery = useQuery({
    queryKey: ['event', event.id, 'staff'],
    queryFn: async () => {
      const response = await apiFetch<{ items: EventStaffMember[] }>(`/events/${event.id}/staff`);
      return response.data.items;
    },
    enabled: canManage,
  });

  const candidatesQuery = useQuery({
    queryKey: ['event', event.id, 'staff-candidates'],
    queryFn: async () => {
      const response = await apiFetch<{ items: OrganizationMember[] }>(
        `/events/${event.id}/staff/candidates`,
      );
      return response.data.items;
    },
    enabled: canManage,
  });

  const staff = staffQuery.data ?? [];
  const assignedUserIds = new Set(staff.map((member) => member.userId));
  const candidates = (candidatesQuery.data ?? []).filter(
    (candidate) => !assignedUserIds.has(candidate.userId),
  );

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['event', event.id, 'staff'] });
    void queryClient.invalidateQueries({ queryKey: ['event', event.id, 'staff-candidates'] });
  };

  const assignMutation = useMutation({
    mutationFn: async () => {
      if (!userId) {
        throw new Error('Pilih anggota terlebih dahulu.');
      }
      if (!allSessions && sessionIds.length === 0) {
        throw new Error('Pilih minimal satu sesi atau izinkan semua sesi.');
      }

      await apiFetch(`/events/${event.id}/staff`, {
        method: 'POST',
        body: JSON.stringify({
          userId,
          roleKey,
          allSessions,
          sessionIds: allSessions ? undefined : sessionIds,
        }),
      });
    },
    onSuccess: () => {
      toast.success('Staff berhasil ditugaskan.');
      setUserId('');
      setAllSessions(true);
      setSessionIds([]);
      setError(null);
      refresh();
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : mutationError instanceof Error
            ? mutationError.message
            : 'Gagal menugaskan staff.',
      );
    },
  });

  const removeMutation = useMutation({
    mutationFn: async (staffId: string) => {
      await apiFetch(`/events/${event.id}/staff/${staffId}`, { method: 'DELETE' });
    },
    onSuccess: () => {
      toast.success('Staff berhasil dihapus dari event.');
      setRemoveTarget(null);
      refresh();
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal menghapus staff.',
      );
    },
  });

  function submit(eventForm: FormEvent<HTMLFormElement>) {
    eventForm.preventDefault();
    if (!userId) {
      setError('Pilih anggota yang akan ditugaskan.');
      return;
    }
    setError(null);
    assignMutation.mutate();
  }

  if (!canManage) {
    return null;
  }

  return (
    <div className="space-y-5">
      <Card className="p-6">
        <div className="flex items-start gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <UserPlus className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Tugaskan staff event</h2>
            <p className="mt-1 text-sm text-slate-500">
              Staff harus merupakan anggota aktif organisasi. Operator dapat dibatasi ke sesi
              tertentu.
            </p>
          </div>
        </div>

        <form className="mt-5 grid gap-3 lg:grid-cols-3" onSubmit={submit}>
          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-slate-700">Anggota</span>
            <SearchableSelect
              value={userId}
              onChange={setUserId}
              options={[
                { value: '', label: 'Pilih anggota' },
                ...candidates.map((candidate) => ({
                  value: candidate.userId,
                  label: candidate.name,
                  description: candidate.email,
                })),
              ]}
              placeholder="Pilih anggota"
              searchPlaceholder="Cari nama atau email..."
              ariaLabel="Pilih anggota staff"
              disabled={!writable || assignMutation.isPending}
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-slate-700">Role event</span>
            <SearchableSelect
              value={roleKey}
              onChange={(value) => setRoleKey(value as EventStaffRoleKey)}
              options={EVENT_STAFF_ROLE_KEYS.map((key) => ({
                value: key,
                label: eventRoleLabel[key],
              }))}
              searchPlaceholder="Cari role..."
              ariaLabel="Role event"
              disabled={!writable || assignMutation.isPending}
            />
          </div>

          <div className="flex items-end">
            <Button type="submit" disabled={!writable || assignMutation.isPending}>
              {assignMutation.isPending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="size-4" aria-hidden="true" />
              )}
              Tugaskan
            </Button>
          </div>

          <div className="lg:col-span-3">
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={allSessions}
                onChange={(event) => setAllSessions(event.target.checked)}
                className="size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                disabled={!writable || assignMutation.isPending}
              />
              Akses ke semua sesi event
            </label>

            {!allSessions ? (
              <div className="mt-3 grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
                {activeSessions.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Belum ada sesi aktif. Tambahkan sesi terlebih dahulu.
                  </p>
                ) : (
                  activeSessions.map((session) => (
                    <label
                      key={session.id}
                      className="flex items-start gap-2 text-sm text-slate-600"
                    >
                      <input
                        type="checkbox"
                        checked={sessionIds.includes(session.id)}
                        onChange={(event) =>
                          setSessionIds((current) =>
                            event.target.checked
                              ? [...current, session.id]
                              : current.filter((id) => id !== session.id),
                          )
                        }
                        className="mt-0.5 size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                        disabled={!writable || assignMutation.isPending}
                      />
                      <span>
                        {session.name}
                        <span className="block text-xs text-slate-400">
                          {formatEventDateTime(session.startsAt, event.timezone)}
                        </span>
                      </span>
                    </label>
                  ))
                )}
              </div>
            ) : null}
          </div>
        </form>

        {error ? (
          <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        ) : null}
        {candidatesQuery.isSuccess && candidates.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            Semua anggota aktif sudah ditugaskan atau belum ada anggota lain.
          </p>
        ) : null}
      </Card>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 p-6">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Staff dan operator</h2>
            <p className="mt-1 text-sm text-slate-500">
              Akses staff mengikuti event dan pembatasan sesi.
            </p>
          </div>
          <Badge variant="neutral">{staff.length} orang</Badge>
        </div>

        {staffQuery.isPending ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
            <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
            Memuat staff...
          </div>
        ) : staffQuery.isError ? (
          <div className="p-6">
            <p className="text-sm text-rose-700">Gagal memuat staff event.</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => void staffQuery.refetch()}
            >
              Coba lagi
            </Button>
          </div>
        ) : staff.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Belum ada staff event"
            description="Tugaskan event staff atau check-in operator untuk membantu operasional."
            className="m-4 border-0 bg-transparent"
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {staff.map((member) => {
              const scopedSessions = member.allSessions
                ? activeSessions
                : activeSessions.filter((session) => member.sessionIds.includes(session.id));

              return (
                <div
                  key={member.id}
                  className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900">{member.name}</p>
                      <Badge variant="brand">{eventRoleLabel[member.roleKey]}</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">{member.email}</p>
                    <p className="mt-1 text-xs text-slate-400">
                      {member.allSessions
                        ? 'Akses semua sesi'
                        : `Sesi: ${scopedSessions.map((session) => session.name).join(', ') || 'Belum dipilih'}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!writable || removeMutation.isPending}
                      onClick={() => setRemoveTarget(member)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      Cabut akses
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="Cabut akses staff?"
        description={
          removeTarget
            ? `${removeTarget.name} tidak akan dapat mengakses event ini lagi.`
            : undefined
        }
        confirmLabel="Cabut akses"
        variant="danger"
        busy={removeMutation.isPending}
        error={removeMutation.error instanceof ApiError ? removeMutation.error.message : null}
        onClose={() => setRemoveTarget(null)}
        onConfirm={() => {
          if (removeTarget) {
            removeMutation.mutate(removeTarget.id);
          }
        }}
      />
    </div>
  );
}
