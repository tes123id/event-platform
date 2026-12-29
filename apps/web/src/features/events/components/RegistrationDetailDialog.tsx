import { useQuery } from '@tanstack/react-query';
import type { EventDetail, RegistrationDetail, RegistrationQr } from '@event-platform/shared';
import { Download, ExternalLink, LoaderCircle, QrCode, Ticket, X } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { apiFetch, ApiError } from '../../../lib/api';
import { registrationStatusVariant } from '../event-utils';
import { renderParticipantTicketCard } from '../ticket-card';

interface RegistrationDetailDialogProps {
  event: EventDetail;
  eventId: string;
  registrationId: string;
  onClose: () => void;
}

export function RegistrationDetailDialog({
  event,
  eventId,
  registrationId,
  onClose,
}: RegistrationDetailDialogProps) {
  const detailQuery = useQuery({
    queryKey: ['registration', eventId, registrationId],
    queryFn: async () => {
      const response = await apiFetch<{ registration: RegistrationDetail }>(
        `/events/${eventId}/registrations/${registrationId}`,
      );
      return response.data.registration;
    },
  });

  const qrQuery = useQuery({
    queryKey: ['registration', eventId, registrationId, 'qr'],
    queryFn: async () => {
      const response = await apiFetch<{ qr: RegistrationQr }>(
        `/events/${eventId}/registrations/${registrationId}/qr`,
      );
      return response.data.qr;
    },
    enabled: Boolean(detailQuery.data?.qrActive),
    retry: false,
  });

  const registration = detailQuery.data;

  const ticketCardQuery = useQuery({
    queryKey: ['registration', eventId, registrationId, 'ticket-card', qrQuery.data?.ticketUrl],
    queryFn: async () => {
      if (!registration || !qrQuery.data) {
        throw new Error('QR tiket belum tersedia.');
      }

      return renderParticipantTicketCard({
        eventName: event.name,
        eventStartsAt: event.startsAt,
        eventTimezone: event.timezone,
        eventLocation: event.locationName,
        participantName: registration.participantName,
        registrationNumber: registration.registrationNumber,
        qrImageDataUrl: qrQuery.data.qrImageDataUrl,
      });
    },
    enabled: Boolean(registration && qrQuery.data),
    retry: false,
    staleTime: Infinity,
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="registration-detail-title"
    >
      <Card className="max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="registration-detail-title" className="text-lg font-semibold text-slate-900">
              Detail peserta
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Nomor registrasi {registration?.registrationNumber ?? '—'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Tutup detail"
          >
            <X className="size-4" />
          </button>
        </div>

        {detailQuery.isPending ? (
          <div className="flex items-center gap-2 py-10 text-sm text-slate-500">
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            Memuat detail...
          </div>
        ) : detailQuery.isError || !registration ? (
          <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {detailQuery.error instanceof ApiError
              ? detailQuery.error.message
              : 'Gagal memuat detail registrasi.'}
          </p>
        ) : (
          <div className="mt-5 space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={registrationStatusVariant(registration.status)}>
                {registration.status}
              </Badge>
              <Badge variant="neutral">{registration.source}</Badge>
              {registration.qrActive ? <Badge variant="info">QR aktif</Badge> : null}
            </div>

            <div className="grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                  Nama
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  {registration.participantName}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                  Institusi
                </p>
                <p className="mt-1 text-sm text-slate-700">
                  {registration.participantInstitution || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                  Email
                </p>
                <p className="mt-1 text-sm text-slate-700">
                  {registration.participantEmail || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                  Telepon
                </p>
                <p className="mt-1 text-sm text-slate-700">
                  {registration.participantPhone || '—'}
                </p>
              </div>
            </div>

            {registration.answers.length > 0 ? (
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Data tambahan</h3>
                <div className="mt-2 space-y-2">
                  {registration.answers.map((answer) => (
                    <div
                      key={answer.customFieldId}
                      className="flex flex-col gap-1 rounded-lg border border-slate-100 p-3 sm:flex-row sm:justify-between"
                    >
                      <span className="text-xs text-slate-500">{answer.label}</span>
                      <span className="text-sm text-slate-800">
                        {Array.isArray(answer.value)
                          ? answer.value.join(', ')
                          : String(answer.value ?? '—')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div>
              <h3 className="text-sm font-semibold text-slate-900">Riwayat kehadiran</h3>
              {registration.attendanceHistory.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">
                  Belum ada attendance untuk peserta ini.
                </p>
              ) : (
                <div className="mt-2 space-y-2">
                  {registration.attendanceHistory.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded-lg border border-slate-100 p-3 text-sm"
                    >
                      <span className="text-slate-700">{item.sessionName}</span>
                      <span className="text-xs text-slate-500">
                        {new Date(item.checkedInAt).toLocaleString('id-ID')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {registration.qrActive ? (
              <div className="rounded-xl border border-brand-100 bg-brand-50/50 p-4">
                <div className="flex items-center gap-2">
                  <QrCode className="size-4 text-brand-600" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-slate-900">QR tiket</h3>
                </div>
                {qrQuery.isPending ? (
                  <div className="mt-3 flex items-center gap-2 text-sm text-slate-500">
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    Memuat QR...
                  </div>
                ) : qrQuery.isError || !qrQuery.data ? (
                  <p className="mt-2 text-sm text-rose-700">
                    QR belum dapat dimuat. Gunakan tombol reissue.
                  </p>
                ) : (
                  <div className="mt-3 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
                    <img
                      src={qrQuery.data.qrImageDataUrl}
                      alt="QR tiket peserta"
                      className="size-40 shrink-0 rounded-xl bg-white p-2 shadow-sm ring-1 ring-slate-200"
                    />
                    <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                        <a
                          href={qrQuery.data.qrImageDataUrl}
                          download={`qr-${registration.registrationNumber}.png`}
                          className={buttonClasses({
                            variant: 'secondary',
                            size: 'sm',
                            className: 'w-full sm:w-auto',
                          })}
                        >
                          <Download className="size-4" aria-hidden="true" />
                          Unduh QR
                        </a>
                        {ticketCardQuery.data ? (
                          <a
                            href={ticketCardQuery.data}
                            download={`tiket-${registration.registrationNumber}.png`}
                            className={buttonClasses({
                              variant: 'primary',
                              size: 'sm',
                              className: 'w-full sm:w-auto',
                            })}
                          >
                            <Ticket className="size-4" aria-hidden="true" />
                            Unduh Tiket
                          </a>
                        ) : ticketCardQuery.isError ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            className="w-full sm:w-auto"
                            onClick={() => void ticketCardQuery.refetch()}
                          >
                            <Download className="size-4" aria-hidden="true" />
                            Coba lagi
                          </Button>
                        ) : (
                          <Button variant="primary" size="sm" className="w-full sm:w-auto" disabled>
                            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                            Menyiapkan tiket...
                          </Button>
                        )}
                        <a
                          href={qrQuery.data.ticketUrl}
                          target="_blank"
                          rel="noreferrer"
                          className={buttonClasses({
                            variant: 'secondary',
                            size: 'sm',
                            className: 'w-full sm:w-auto',
                          })}
                        >
                          <ExternalLink className="size-4" aria-hidden="true" />
                          Buka tiket
                        </a>
                      </div>
                      <p className="mt-2 text-xs leading-5 text-slate-500">
                        Unduh QR atau tiket digital (PNG) untuk dibagikan ke peserta.
                      </p>
                      {ticketCardQuery.isError ? (
                        <p className="mt-1 text-xs text-rose-700">
                          Gambar tiket gagal disiapkan. QR tetap dapat diunduh atau dibuka lewat
                          tautan tiket.
                        </p>
                      ) : null}
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        )}
      </Card>
    </div>
  );
}
