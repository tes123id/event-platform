import type { PublicRegistrationResult } from '@event-platform/shared';
import { ArrowRight, CheckCircle2, Clock3, Ticket } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { registrationStatusVariant } from '../../events/event-utils';

interface LocationState {
  result?: PublicRegistrationResult;
}

export function RegistrationSuccessPage() {
  const location = useLocation();
  const result = (location.state as LocationState | null)?.result;

  if (!result) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <Card className="p-8 text-center">
          <h1 className="text-2xl font-semibold text-slate-950">Status registrasi</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            Halaman konfirmasi tidak memiliki data registrasi. Gunakan pencarian status dengan nomor
            registrasi dan kontak yang digunakan.
          </p>
          <Link to="/registration/status" className={buttonClasses({ className: 'mt-5' })}>
            Cek status registrasi
          </Link>
        </Card>
      </div>
    );
  }

  const confirmed = result.status === 'confirmed';

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6 sm:py-16">
      <Card className="overflow-hidden">
        <div className="bg-slate-950 p-8 text-center text-white">
          <span
            className={`mx-auto flex size-14 items-center justify-center rounded-2xl ${
              confirmed ? 'bg-emerald-400/15 text-emerald-300' : 'bg-amber-400/15 text-amber-300'
            }`}
          >
            {confirmed ? (
              <CheckCircle2 className="size-7" aria-hidden="true" />
            ) : (
              <Clock3 className="size-7" aria-hidden="true" />
            )}
          </span>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight">
            {confirmed ? 'Registrasi berhasil' : 'Registrasi diterima'}
          </h1>
          <p className="mt-2 text-sm text-slate-300">{result.message}</p>
        </div>

        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">
                {result.event.name}
              </p>
              <p className="mt-1 font-mono text-lg font-semibold text-slate-900">
                {result.registrationNumber}
              </p>
            </div>
            <Badge variant={registrationStatusVariant(result.status)}>{result.status}</Badge>
          </div>

          <div className="mt-5 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">
            {confirmed
              ? 'Tiket digital Anda sudah terbit. Simpan tautan tiket dan tunjukkan QR saat check-in.'
              : result.status === 'waitlisted'
                ? 'Kuota saat ini penuh. Registrasi Anda masuk daftar tunggu dan akan dihubungi jika slot tersedia.'
                : 'Penyelenggara akan meninjau registrasi Anda. Status dapat dicek menggunakan nomor registrasi dan email/telepon yang digunakan.'}
          </div>

          <div className="mt-6 flex flex-wrap gap-2">
            {confirmed && result.ticketUrl ? (
              <a href={result.ticketUrl} className={buttonClasses()}>
                <Ticket className="size-4" aria-hidden="true" />
                Buka Tiket
                <ArrowRight className="size-4" aria-hidden="true" />
              </a>
            ) : null}
            <Link
              to="/registration/status"
              className={buttonClasses({
                variant: confirmed ? 'secondary' : 'primary',
              })}
            >
              Cek Status Registrasi
            </Link>
            <Link
              to={`/events/${result.event.slug}`}
              className={buttonClasses({ variant: 'ghost' })}
            >
              Kembali ke event
            </Link>
          </div>
        </div>
      </Card>
    </div>
  );
}
