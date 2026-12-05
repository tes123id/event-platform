import type {
  AnnouncementAudience,
  AnnouncementChannel,
  EventAnnouncement,
  EventDetail,
} from '@event-platform/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle, Mail, Megaphone, MessageCircle, RefreshCw, Send } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Input } from '../../../components/ui/Input';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { Textarea } from '../../../components/ui/Textarea';
import { apiFetch, ApiError } from '../../../lib/api';

interface AnnouncementManagerProps {
  event: EventDetail;
}

const audienceLabels: Record<AnnouncementAudience, string> = {
  confirmed: 'Peserta confirmed',
  pending: 'Peserta pending',
  checked_in: 'Peserta yang sudah check-in',
};

const channelLabels: Record<AnnouncementChannel, string> = {
  email: 'Email',
  whatsapp: 'WhatsApp',
};

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

export function AnnouncementManager({ event }: AnnouncementManagerProps) {
  const queryClient = useQueryClient();
  const [audience, setAudience] = useState<AnnouncementAudience>('confirmed');
  const [sessionId, setSessionId] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [channels, setChannels] = useState<AnnouncementChannel[]>(['email']);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const announcementsQuery = useQuery({
    queryKey: ['event', event.id, 'announcements'],
    queryFn: async (): Promise<EventAnnouncement[]> => {
      const response = await apiFetch<{ items: EventAnnouncement[] }>(
        `/events/${event.id}/announcements`,
      );
      return response.data.items;
    },
  });

  const sendMutation = useMutation({
    mutationFn: async (): Promise<EventAnnouncement> => {
      const response = await apiFetch<{ announcement: EventAnnouncement }>(
        `/events/${event.id}/announcements`,
        {
          method: 'POST',
          body: JSON.stringify({
            subject: subject.trim(),
            message: message.trim(),
            audience,
            sessionId: audience === 'checked_in' && sessionId ? sessionId : null,
            channels,
          }),
        },
      );
      return response.data.announcement;
    },
    onSuccess: (announcement) => {
      setConfirmOpen(false);
      setSubject('');
      setMessage('');
      setNotice(
        `Pengumuman diproses untuk ${announcement.recipientCount} penerima: ${announcement.sentCount} pengiriman berhasil, ${announcement.failedCount} gagal.`,
      );
      void queryClient.invalidateQueries({
        queryKey: ['event', event.id, 'announcements'],
      });
    },
  });

  const activeSessions = event.sessions.filter((session) => session.status !== 'archived');
  const formValid =
    subject.trim().length >= 3 && message.trim().length >= 10 && channels.length > 0;
  const sendError =
    sendMutation.error instanceof ApiError
      ? sendMutation.error.message
      : sendMutation.error
        ? 'Gagal mengirim pengumuman.'
        : null;

  function toggleChannel(channel: AnnouncementChannel) {
    setChannels((current) =>
      current.includes(channel)
        ? current.filter((item) => item !== channel)
        : [...current, channel],
    );
  }

  function submit(eventForm: FormEvent<HTMLFormElement>) {
    eventForm.preventDefault();
    if (!formValid) {
      return;
    }
    setNotice(null);
    sendMutation.reset();
    setConfirmOpen(true);
  }

  return (
    <div className="space-y-5">
      {notice ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      ) : null}

      <Card className="p-5">
        <div className="flex items-start gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <Megaphone className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Kirim pengumuman</h2>
            <p className="mt-1 text-sm text-slate-500">
              Kirim email dan/atau WhatsApp kepada peserta terpilih. Maksimal 200 penerima per
              pengiriman; hanya peserta dengan kontak pada channel yang dipilih yang dihubungi.
            </p>
          </div>
        </div>

        <form className="mt-5 grid gap-4 lg:grid-cols-2" onSubmit={submit}>
          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-slate-700">Audiens</span>
            <SearchableSelect
              value={audience}
              onChange={(value) => {
                setAudience(value as AnnouncementAudience);
                if (value !== 'checked_in') {
                  setSessionId('');
                }
              }}
              options={(Object.keys(audienceLabels) as AnnouncementAudience[]).map((value) => ({
                value,
                label: audienceLabels[value],
              }))}
              searchPlaceholder="Cari audiens..."
              ariaLabel="Audiens pengumuman"
            />
          </div>

          {audience === 'checked_in' ? (
            <div className="space-y-1.5">
              <span className="block text-sm font-medium text-slate-700">Sesi</span>
              <SearchableSelect
                value={sessionId}
                onChange={setSessionId}
                options={[
                  { value: '', label: 'Semua sesi' },
                  ...activeSessions.map((session) => ({
                    value: session.id,
                    label: session.name,
                  })),
                ]}
                searchPlaceholder="Cari sesi..."
                ariaLabel="Sesi pengumuman"
              />
            </div>
          ) : (
            <div className="hidden lg:block" />
          )}

          <div className="lg:col-span-2">
            <span className="block text-sm font-medium text-slate-700">Channel pengiriman</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {(['email', 'whatsapp'] as AnnouncementChannel[]).map((channel) => (
                <label
                  key={channel}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${
                    channels.includes(channel)
                      ? 'border-brand-200 bg-brand-50 text-brand-800'
                      : 'border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={channels.includes(channel)}
                    onChange={() => toggleChannel(channel)}
                    className="size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                  />
                  {channel === 'email' ? (
                    <Mail className="size-4" aria-hidden="true" />
                  ) : (
                    <MessageCircle className="size-4" aria-hidden="true" />
                  )}
                  {channelLabels[channel]}
                </label>
              ))}
            </div>
          </div>

          <div className="lg:col-span-2">
            <Input
              label="Subjek"
              value={subject}
              onChange={(eventValue) => setSubject(eventValue.target.value)}
              placeholder="Contoh: Informasi lokasi dan waktu check-in"
              minLength={3}
              maxLength={150}
              required
            />
          </div>

          <div className="lg:col-span-2">
            <Textarea
              label="Pesan"
              value={message}
              onChange={(eventValue) => setMessage(eventValue.target.value)}
              placeholder="Tulis informasi yang ingin disampaikan kepada peserta..."
              rows={6}
              minLength={10}
              maxLength={5000}
              hint={`${message.length}/5000 karakter.`}
              required
            />
          </div>

          <div className="flex justify-end lg:col-span-2">
            <Button type="submit" disabled={!formValid || sendMutation.isPending}>
              {sendMutation.isPending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="size-4" aria-hidden="true" />
              )}
              Kirim pengumuman
            </Button>
          </div>
        </form>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Riwayat pengumuman</h2>
            <p className="mt-1 text-sm text-slate-500">
              Pengumuman yang sudah dikirim beserta jumlah keberhasilan pengiriman.
            </p>
          </div>
          <Badge variant="neutral">{announcementsQuery.data?.length ?? 0} pengumuman</Badge>
        </div>

        {announcementsQuery.isPending ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
            <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
            Memuat riwayat...
          </div>
        ) : announcementsQuery.isError ? (
          <div className="p-6">
            <p className="text-sm text-rose-700">Gagal memuat riwayat pengumuman.</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => void announcementsQuery.refetch()}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              Coba lagi
            </Button>
          </div>
        ) : announcementsQuery.data && announcementsQuery.data.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-[0.12em] text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Tanggal</th>
                  <th className="px-4 py-3 font-medium">Subjek</th>
                  <th className="px-4 py-3 font-medium">Audiens</th>
                  <th className="px-4 py-3 font-medium">Channel</th>
                  <th className="px-4 py-3 font-medium">Penerima</th>
                  <th className="px-4 py-3 font-medium">Terkirim</th>
                  <th className="px-4 py-3 font-medium">Gagal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {announcementsQuery.data.map((announcement) => (
                  <tr key={announcement.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatDate(announcement.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{announcement.subject}</p>
                      <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                        {announcement.message}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {audienceLabels[announcement.audience]}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {announcement.channels.map((channel) => (
                          <Badge key={channel} variant="neutral">
                            {channelLabels[channel]}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {announcement.recipientCount}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-emerald-600">
                      {announcement.sentCount}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-rose-600">
                      {announcement.failedCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={Mail}
            title="Belum ada pengumuman"
            description="Pengumuman yang Anda kirim akan muncul di sini bersama statistik pengiriman."
            className="m-4 border-0 bg-transparent"
          />
        )}
      </Card>

      <ConfirmDialog
        open={confirmOpen}
        title="Kirim pengumuman?"
        description={`Pengumuman akan dikirim melalui ${channels
          .map((channel) => channelLabels[channel])
          .join(
            ' dan ',
          )} kepada ${audienceLabels[audience].toLowerCase()}. Pastikan subjek dan pesan sudah benar.`}
        confirmLabel="Kirim"
        busy={sendMutation.isPending}
        error={sendError}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => sendMutation.mutate()}
      />
    </div>
  );
}
