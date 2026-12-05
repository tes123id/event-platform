import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { EventDetail, EventSession } from '@event-platform/shared';
import {
  Archive,
  ArchiveRestore,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Clock3,
  LoaderCircle,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge, type BadgeVariant } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Input } from '../../../components/ui/Input';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';
import { formatEventDateTime, fromDateTimeLocal, toDateTimeLocal } from '../event-utils';

interface SessionManagerProps {
  event: EventDetail;
  canManage: boolean;
}

const sessionStatusVariant: Record<EventSession['status'], BadgeVariant> = {
  scheduled: 'info',
  completed: 'success',
  cancelled: 'danger',
  archived: 'neutral',
};

interface SessionFormState {
  name: string;
  location: string;
  startsAt: string;
  endsAt: string;
  checkinOpensAt: string;
  checkinClosesAt: string;
  capacity: string;
  isRequired: boolean;
}

function emptyForm(event: EventDetail): SessionFormState {
  return {
    name: '',
    location: '',
    startsAt: toDateTimeLocal(event.startsAt, event.timezone),
    endsAt: toDateTimeLocal(event.endsAt, event.timezone),
    checkinOpensAt: '',
    checkinClosesAt: '',
    capacity: '',
    isRequired: false,
  };
}

export function SessionManager({ event, canManage }: SessionManagerProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const writable = canManage && !['completed', 'cancelled', 'archived'].includes(event.status);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EventSession | null>(null);
  const [form, setForm] = useState<SessionFormState>(() => emptyForm(event));
  const [error, setError] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<EventSession | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EventSession | null>(null);
  const [archivedOpen, setArchivedOpen] = useState(false);

  const sessions = [...event.sessions].sort((a, b) => a.sortOrder - b.sortOrder);
  const activeSessions = sessions.filter((session) => session.status !== 'archived');
  const archivedSessions = sessions.filter((session) => session.status === 'archived');

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ['event', event.id] });
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) {
        throw new Error('Nama sesi wajib diisi.');
      }

      const startIso = fromDateTimeLocal(form.startsAt, event.timezone);
      const endIso = fromDateTimeLocal(form.endsAt, event.timezone);

      if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
        throw new Error('Waktu selesai sesi harus setelah waktu mulai.');
      }

      const payload = {
        name: form.name.trim(),
        location: form.location.trim() || null,
        startsAt: startIso,
        endsAt: endIso,
        checkinOpensAt: form.checkinOpensAt
          ? fromDateTimeLocal(form.checkinOpensAt, event.timezone)
          : null,
        checkinClosesAt: form.checkinClosesAt
          ? fromDateTimeLocal(form.checkinClosesAt, event.timezone)
          : null,
        capacity: form.capacity ? Number(form.capacity) : null,
        isRequired: form.isRequired,
      };

      const path = editing
        ? `/events/${event.id}/sessions/${editing.id}`
        : `/events/${event.id}/sessions`;

      const response = await apiFetch<{ session: EventSession }>(path, {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });

      return response.data.session;
    },
    onSuccess: () => {
      toast.success(editing ? 'Sesi berhasil diperbarui.' : 'Sesi berhasil dibuat.');
      setFormOpen(false);
      setEditing(null);
      setError(null);
      refresh();
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : mutationError instanceof Error
            ? mutationError.message
            : 'Gagal menyimpan sesi.',
      );
    },
  });

  const archiveMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      await apiFetch(`/events/${event.id}/sessions/${sessionId}/archive`, {
        method: 'POST',
      });
    },
    onSuccess: () => {
      setArchiveTarget(null);
      toast.success('Sesi berhasil diarsipkan.');
      refresh();
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal mengarsipkan sesi.',
      );
    },
  });

  const unarchiveMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      await apiFetch(`/events/${event.id}/sessions/${sessionId}/unarchive`, {
        method: 'POST',
      });
    },
    onSuccess: () => {
      toast.success('Sesi dikeluarkan dari arsip.');
      refresh();
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : 'Gagal mengeluarkan sesi dari arsip.',
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (input: { sessionId: string; reason: string }) => {
      await apiFetch(`/events/${event.id}/sessions/${input.sessionId}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason: input.reason }),
      });
    },
    onSuccess: () => {
      setDeleteTarget(null);
      toast.success('Sesi berhasil dihapus permanen.');
      refresh();
    },
    onError: (mutationError) => {
      setError(mutationError instanceof ApiError ? mutationError.message : 'Gagal menghapus sesi.');
    },
  });

  const reorderMutation = useMutation({
    mutationFn: async (sessionIds: string[]) => {
      await apiFetch(`/events/${event.id}/sessions/reorder`, {
        method: 'POST',
        body: JSON.stringify({ sessionIds }),
      });
    },
    onSuccess: () => {
      toast.success('Urutan sesi diperbarui.');
      refresh();
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal mengurutkan sesi.',
      );
    },
  });

  function openCreate() {
    setEditing(null);
    setForm(emptyForm(event));
    setError(null);
    setFormOpen(true);
  }

  function openEdit(session: EventSession) {
    setEditing(session);
    setForm({
      name: session.name,
      location: session.location ?? '',
      startsAt: toDateTimeLocal(session.startsAt, event.timezone),
      endsAt: toDateTimeLocal(session.endsAt, event.timezone),
      checkinOpensAt: session.checkinOpensAt
        ? toDateTimeLocal(session.checkinOpensAt, event.timezone)
        : '',
      checkinClosesAt: session.checkinClosesAt
        ? toDateTimeLocal(session.checkinClosesAt, event.timezone)
        : '',
      capacity: session.capacity ? String(session.capacity) : '',
      isRequired: session.isRequired,
    });
    setError(null);
    setFormOpen(true);
  }

  function move(index: number, direction: -1 | 1) {
    const next = [...activeSessions];
    const target = index + direction;

    if (target < 0 || target >= next.length) {
      return;
    }

    const [item] = next.splice(index, 1);
    if (!item) return;
    next.splice(target, 0, item);
    reorderMutation.mutate([...next, ...archivedSessions].map((session) => session.id));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    saveMutation.mutate();
  }

  const busy =
    saveMutation.isPending ||
    archiveMutation.isPending ||
    unarchiveMutation.isPending ||
    deleteMutation.isPending ||
    reorderMutation.isPending;

  return (
    <div className="space-y-5">
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Sesi event</h2>
            <p className="mt-1 text-sm text-slate-500">
              Kehadiran dicatat per sesi. QR peserta berlaku untuk seluruh sesi event.
            </p>
          </div>
          {writable && !formOpen ? (
            <Button onClick={openCreate}>
              <Plus className="size-4" aria-hidden="true" />
              Tambah Sesi
            </Button>
          ) : null}
        </div>

        {formOpen ? (
          <form
            onSubmit={submit}
            className="mt-5 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-900">
                {editing ? 'Edit sesi' : 'Sesi baru'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"
                aria-label="Tutup form sesi"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Input
                  label="Nama sesi"
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  placeholder="Contoh: Opening Session"
                  required
                  disabled={busy}
                />
              </div>
              <Input
                label="Mulai"
                type="datetime-local"
                value={form.startsAt}
                onChange={(event) => setForm({ ...form, startsAt: event.target.value })}
                required
                disabled={busy}
              />
              <Input
                label="Selesai"
                type="datetime-local"
                value={form.endsAt}
                onChange={(event) => setForm({ ...form, endsAt: event.target.value })}
                required
                disabled={busy}
              />
              <Input
                label="Lokasi / ruangan"
                value={form.location}
                onChange={(event) => setForm({ ...form, location: event.target.value })}
                placeholder="Main Hall"
                disabled={busy}
              />
              <Input
                label="Kuota sesi"
                type="number"
                min={1}
                value={form.capacity}
                onChange={(event) => setForm({ ...form, capacity: event.target.value })}
                placeholder="Tidak dibatasi"
                hint="Opsional; menjadi batas RSVP sesi."
                disabled={busy}
              />
              <Input
                label="Check-in dibuka"
                type="datetime-local"
                value={form.checkinOpensAt}
                onChange={(event) => setForm({ ...form, checkinOpensAt: event.target.value })}
                hint="Kosongkan untuk default 60 menit sebelum sesi."
                disabled={busy}
              />
              <Input
                label="Check-in ditutup"
                type="datetime-local"
                value={form.checkinClosesAt}
                onChange={(event) => setForm({ ...form, checkinClosesAt: event.target.value })}
                hint="Kosongkan untuk default akhir sesi."
                disabled={busy}
              />
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input
                  type="checkbox"
                  checked={form.isRequired}
                  onChange={(event) => setForm({ ...form, isRequired: event.target.checked })}
                  className="size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                  disabled={busy}
                />
                Sesi wajib untuk laporan lanjutan
              </label>
            </div>

            {error ? (
              <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                {error}
              </p>
            ) : null}

            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={busy}>
                Batal
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : null}
                Simpan Sesi
              </Button>
            </div>
          </form>
        ) : null}

        {error && !formOpen ? (
          <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        ) : null}

        <div className="mt-5 space-y-3">
          {activeSessions.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title={archivedSessions.length > 0 ? 'Tidak ada sesi aktif' : 'Belum ada sesi'}
              description="Tambahkan minimal satu sesi sebelum event dapat dipublish."
              className="border-0 bg-transparent py-10"
            />
          ) : (
            activeSessions.map((session, index) => (
              <div key={session.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={sessionStatusVariant[session.status]}>{session.status}</Badge>
                      {session.isRequired ? <Badge variant="warning">Wajib</Badge> : null}
                      <Badge variant="info">{session.rsvpCount} RSVP</Badge>
                    </div>
                    <h3 className="mt-2 text-sm font-semibold text-slate-900">{session.name}</h3>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays className="size-3.5" aria-hidden="true" />
                        {formatEventDateTime(session.startsAt, event.timezone)}
                      </span>
                      {session.location ? (
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="size-3.5" aria-hidden="true" />
                          {session.location}
                        </span>
                      ) : null}
                      <span className="inline-flex items-center gap-1.5">
                        <Clock3 className="size-3.5" aria-hidden="true" />
                        Check-in{' '}
                        {session.checkinOpensAt
                          ? formatEventDateTime(session.checkinOpensAt, event.timezone)
                          : '—'}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="size-3.5" aria-hidden="true" />
                        {session.capacity
                          ? `${session.rsvpCount}/${session.capacity} RSVP`
                          : `${session.rsvpCount} RSVP`}
                      </span>
                    </div>
                  </div>

                  {canManage ? (
                    <div className="flex shrink-0 items-center gap-1">
                      {writable && session.status !== 'archived' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => move(index, -1)}
                            disabled={index === 0 || busy}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                            aria-label="Naikkan sesi"
                          >
                            <ChevronUp className="size-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => move(index, 1)}
                            disabled={index === activeSessions.length - 1 || busy}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                            aria-label="Turunkan sesi"
                          >
                            <ChevronDown className="size-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(session)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            aria-label={`Edit ${session.name}`}
                            title="Edit sesi"
                          >
                            <Pencil className="size-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setArchiveTarget(session)}
                            className="rounded-lg p-1.5 text-amber-500 hover:bg-amber-50 hover:text-amber-700"
                            aria-label={`Arsipkan ${session.name}`}
                            title="Arsipkan sesi"
                          >
                            <Archive className="size-4" />
                          </button>
                        </>
                      ) : null}
                      {session.status === 'archived' ? (
                        <button
                          type="button"
                          onClick={() => unarchiveMutation.mutate(session.id)}
                          disabled={busy}
                          className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-30"
                          aria-label={`Keluarkan ${session.name} dari arsip`}
                          title="Keluarkan dari arsip"
                        >
                          <ArchiveRestore className="size-4" />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(session)}
                        disabled={busy}
                        className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                        aria-label={`Hapus ${session.name}`}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </div>

        {archivedSessions.length > 0 ? (
          <div className="mt-5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setArchivedOpen((open) => !open)}
              className="flex w-full items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3 text-left transition-colors hover:bg-slate-100"
              aria-expanded={archivedOpen}
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                <Archive className="size-4 text-slate-400" aria-hidden="true" />
                Sesi diarsipkan
                <Badge variant="neutral">{archivedSessions.length}</Badge>
              </span>
              <ChevronDown
                className={`size-4 text-slate-400 transition-transform ${
                  archivedOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {archivedOpen ? (
              <div className="mt-3 space-y-3">
                {archivedSessions.map((session) => (
                  <div key={session.id} className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="neutral">archived</Badge>
                          <Badge variant="info">{session.rsvpCount} RSVP</Badge>
                        </div>
                        <h3 className="mt-2 text-sm font-semibold text-slate-900">
                          {session.name}
                        </h3>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1.5">
                            <CalendarDays className="size-3.5" aria-hidden="true" />
                            {formatEventDateTime(session.startsAt, event.timezone)}
                          </span>
                          {session.location ? (
                            <span className="inline-flex items-center gap-1.5">
                              <MapPin className="size-3.5" aria-hidden="true" />
                              {session.location}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      {canManage ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => unarchiveMutation.mutate(session.id)}
                            disabled={busy}
                            className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-30"
                            aria-label={`Keluarkan ${session.name} dari arsip`}
                            title="Keluarkan dari arsip"
                          >
                            <ArchiveRestore className="size-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(session)}
                            disabled={busy}
                            className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                            aria-label={`Hapus ${session.name}`}
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </Card>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus sesi permanen?"
        description={
          deleteTarget
            ? `Sesi “${deleteTarget.name}” beserta attendance, RSVP, dan penugasan staff terkait akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.`
            : undefined
        }
        confirmLabel="Hapus permanen"
        variant="danger"
        busy={deleteMutation.isPending}
        error={deleteMutation.error instanceof ApiError ? deleteMutation.error.message : null}
        reason={{
          label: 'Alasan menghapus sesi',
          placeholder: 'Jelaskan alasan penghapusan (minimal 3 karakter)...',
          required: true,
          minLength: 3,
        }}
        onClose={() => setDeleteTarget(null)}
        onConfirm={(reason) => {
          if (deleteTarget && reason && reason.trim().length >= 3) {
            deleteMutation.mutate({ sessionId: deleteTarget.id, reason: reason.trim() });
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title="Arsipkan sesi?"
        description={
          archiveTarget
            ? `Sesi “${archiveTarget.name}” akan diarsipkan dan tidak tampil pada pengelolaan aktif.`
            : undefined
        }
        confirmLabel="Arsipkan"
        variant="danger"
        busy={archiveMutation.isPending}
        error={archiveMutation.error instanceof ApiError ? archiveMutation.error.message : null}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => {
          if (archiveTarget) {
            archiveMutation.mutate(archiveTarget.id);
          }
        }}
      />
    </div>
  );
}
