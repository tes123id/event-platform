import { useQuery } from '@tanstack/react-query';
import type { PublicTicket } from '@event-platform/shared';
import {
  ArrowLeft,
  CalendarDays,
  Download,
  LoaderCircle,
  MapPin,
  QrCode,
  ShieldCheck,
  Ticket,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { apiFetch, ApiError } from '../../../lib/api';
import { formatEventDate, formatEventDateTime } from '../../events/event-utils';
import { renderParticipantTicketCard } from '../../events/ticket-card';

export function TicketPage() {
  const { token } = useParams<{ token: string }>();

  const ticketQuery = useQuery({
    queryKey: ['public-ticket', token],
    queryFn: async () => {
      const response = await apiFetch<{ ticket: PublicTicket }>(`/public/tickets/${token}`);
      return response.data.ticket;
    },
    enabled: Boolean(token),
    retry: false,
  });

  const ticketCardQuery = useQuery({
    queryKey: [
      'public-ticket',
      token,
      'ticket-card',
      ticketQuery.data?.ticketUrl,
      ticketQuery.data?.ticketCard,
    ],
    queryFn: async () => {
      const ticket = ticketQuery.data;

      if (!ticket) {
        throw new Error('Tiket belum tersedia.');
      }

      return renderParticipantTicketCard({
        eventName: ticket.event.name,
        eventStartsAt: ticket.event.startsAt,
        timezone: ticket.event.timezone,
        location: ticket.event.locationName,
        participantName: ticket.participant.name,
        registrationNumber: ticket.registrationNumber,
        qrImageDataUrl: ticket.qrImageDataUrl,
        backgroundImageUrl: ticket.ticketCard.backgroundImageUrl,
        headerImageUrl: ticket.ticketCard.headerImageUrl,
        accentColor: ticket.ticketCard.accentColor,
        showHeaderText: ticket.ticketCard.showHeaderText,
      });
    },
    enabled: Boolean(ticketQuery.data),
    retry: false,
    staleTime: Infinity,
  });

  if (ticketQuery.isPending) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
          Memuat tiket...
        </Card>
      </div>
    );
  }

  if (ticketQuery.isError || !ticketQuery.data) {
    const message =
      ticketQuery.error instanceof ApiError
        ? ticketQuery.error.message
        : 'Tiket tidak ditemukan atau sudah tidak berlaku.';

    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <Card className="p-8 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <QrCode className="size-6" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-2xl font-semibold text-slate-950">Tiket tidak tersedia</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">{message}</p>
          <Link to="/events" className={buttonClasses({ variant: 'secondary', className: 'mt-5' })}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            Kembali ke katalog
          </Link>
        </Card>
      </div>
    );
  }

  const ticket = ticketQuery.data;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <Link
        to={`/events/${ticket.event.slug}`}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-slate-900"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Detail event
      </Link>

      <Card className="mt-6 overflow-hidden">
        <div className="bg-slate-950 p-6 text-white sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Badge className="border-0 bg-white/10 text-brand-200 ring-white/15" dot>
              Tiket digital
            </Badge>
            <Badge
              className={
                ticket.status === 'confirmed'
                  ? 'border-0 bg-emerald-400/15 text-emerald-300 ring-emerald-400/20'
                  : 'border-0 bg-rose-400/15 text-rose-300 ring-rose-400/20'
              }
            >
              {ticket.status}
            </Badge>
          </div>
          <h1 className="mt-5 text-2xl font-semibold tracking-tight sm:text-3xl">
            {ticket.event.name}
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            {formatEventDate(ticket.event.startsAt, ticket.event.timezone)}
            {ticket.event.locationName ? ` · ${ticket.event.locationName}` : ''}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 p-6 sm:p-8 md:grid-cols-[220px_1fr]">
          <div className="flex flex-col items-center">
            <img
              src={ticket.qrImageDataUrl}
              alt="QR tiket peserta"
              className="size-52 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200"
            />
            <div className="mt-3 flex w-full flex-col gap-2">
              {ticketCardQuery.data ? (
                <a
                  href={ticketCardQuery.data}
                  download={`tiket-${ticket.registrationNumber}.png`}
                  className={buttonClasses({ variant: 'primary', size: 'sm', className: 'w-full' })}
                >
                  <Download className="size-4" aria-hidden="true" />
                  Unduh Tiket
                </a>
              ) : ticketCardQuery.isError ? null : (
                <Button variant="primary" size="sm" className="w-full" disabled>
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  Menyiapkan tiket...
                </Button>
              )}
              <a
                href={ticket.qrImageDataUrl}
                download={`${ticket.registrationNumber}.png`}
                className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'w-full' })}
              >
                <Download className="size-4" aria-hidden="true" />
                Unduh QR
              </a>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                Peserta
              </p>
              <p className="mt-1 text-lg font-semibold text-slate-900">{ticket.participant.name}</p>
              <p className="mt-1 font-mono text-xs text-slate-500">{ticket.registrationNumber}</p>
            </div>

            <div className="flex gap-2 rounded-xl border border-emerald-100 bg-emerald-50/60 p-4">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <p className="text-xs leading-5 text-emerald-800">
                QR bersifat pribadi dan dapat dicabut oleh penyelenggara. Tunjukkan tiket ini kepada
                operator saat check-in.
              </p>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <Ticket className="size-4 text-brand-600" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900">Sesi event</h2>
              </div>
              <div className="mt-2 space-y-2">
                {ticket.sessions.map((session) => (
                  <div key={session.id} className="rounded-lg border border-slate-100 p-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-800">{session.name}</span>
                      {session.location ? (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                          <MapPin className="size-3" aria-hidden="true" />
                          {session.location}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-500">
                      <CalendarDays className="size-3.5" aria-hidden="true" />
                      {formatEventDateTime(session.startsAt, ticket.event.timezone)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
