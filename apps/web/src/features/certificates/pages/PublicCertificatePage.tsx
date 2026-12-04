import type { PublicCertificate } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Award, LoaderCircle, Printer, ShieldAlert } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { apiFetch, ApiError } from '../../../lib/api';
import { formatEventDate } from '../../events/event-utils';

export function PublicCertificatePage() {
  const { code } = useParams<{ code: string }>();

  const certificateQuery = useQuery({
    queryKey: ['public-certificate', code],
    queryFn: async () => {
      const response = await apiFetch<{ certificate: PublicCertificate }>(
        `/public/certificates/${code}`,
      );
      return response.data.certificate;
    },
    enabled: Boolean(code),
    retry: false,
  });

  if (certificateQuery.isPending) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
          Memuat sertifikat...
        </Card>
      </div>
    );
  }

  if (certificateQuery.isError || !certificateQuery.data) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <Card className="p-8 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <Award className="size-6" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-2xl font-semibold text-slate-950">Sertifikat tidak tersedia</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            {certificateQuery.error instanceof ApiError
              ? certificateQuery.error.message
              : 'Sertifikat tidak ditemukan.'}
          </p>
          <Link to="/" className={buttonClasses({ variant: 'secondary', className: 'mt-5' })}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            Kembali ke beranda
          </Link>
        </Card>
      </div>
    );
  }

  const certificate = certificateQuery.data;
  const eventDate = formatEventDate(certificate.eventStartsAt, certificate.eventTimezone);
  const issuedDate = new Date(certificate.issuedAt).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const signatoryName = certificate.signatoryName || certificate.organizationName;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
      <style>{`
        @media print {
          body * { visibility: hidden; }
          .certificate-print, .certificate-print * { visibility: visible; }
          .certificate-print {
            position: absolute;
            inset: 0;
            width: 100%;
            min-height: 100vh;
            border: none !important;
            box-shadow: none !important;
            padding: 0 !important;
            background: #ffffff !important;
          }
          .no-print { display: none !important; }
          @page { size: A4 landscape; margin: 10mm; }
        }
      `}</style>

      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-slate-900"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Kembali
        </Link>
        <div className="flex items-center gap-2">
          <Badge variant={certificate.status === 'valid' ? 'success' : 'danger'}>
            {certificate.status === 'valid' ? 'Sertifikat valid' : 'Sertifikat dicabut'}
          </Badge>
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer className="size-4" aria-hidden="true" />
            Cetak / Simpan PDF
          </Button>
        </div>
      </div>

      {certificate.status === 'revoked' ? (
        <div className="no-print mt-5 flex gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-800">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            Sertifikat ini telah dicabut
            {certificate.revocationReason ? `: ${certificate.revocationReason}` : '.'}
          </p>
        </div>
      ) : null}

      <div className="certificate-print mt-6 rounded-3xl border-[10px] border-double border-brand-200 bg-white p-8 shadow-xl sm:p-14">
        <div className="border border-brand-100 px-6 py-10 text-center sm:px-12 sm:py-14">
          <p className="text-xs font-semibold uppercase tracking-[0.35em] text-brand-600">
            {certificate.organizationName}
          </p>
          <h1 className="mt-5 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
            {certificate.title}
          </h1>
          <p className="mt-6 text-sm text-slate-500">Diberikan kepada</p>
          <p className="mt-2 text-3xl font-semibold text-slate-950 sm:text-4xl">
            {certificate.participantName}
          </p>
          <div className="mx-auto mt-6 h-px w-24 bg-brand-200" />
          <p className="mx-auto mt-6 max-w-2xl text-sm leading-7 text-slate-600">
            Atas partisipasi dan kehadirannya dalam event
          </p>
          <p className="mt-2 text-xl font-semibold text-slate-900 sm:text-2xl">
            {certificate.eventName}
          </p>
          <p className="mt-2 text-sm text-slate-500">{eventDate}</p>

          <div className="mt-12 flex flex-col items-center justify-between gap-8 text-sm sm:flex-row sm:items-end">
            <div className="text-left text-xs leading-5 text-slate-500">
              <p className="font-semibold uppercase tracking-[0.12em] text-slate-400">
                Diterbitkan
              </p>
              <p className="mt-1">{issuedDate}</p>
              <p className="mt-3 font-semibold uppercase tracking-[0.12em] text-slate-400">
                Kode verifikasi
              </p>
              <p className="mt-1 break-all font-mono text-[11px]">{certificate.code}</p>
            </div>
            <div className="text-center">
              <p className="font-[cursive] text-2xl text-slate-700">{signatoryName}</p>
              <div className="mt-2 h-px w-48 bg-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-900">{signatoryName}</p>
              {certificate.signatoryRole ? (
                <p className="text-xs text-slate-500">{certificate.signatoryRole}</p>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <p className="no-print mt-4 text-center text-xs text-slate-400">
        Verifikasi sertifikat melalui tautan ini. Cetak atau simpan sebagai PDF untuk berkas resmi.
      </p>
    </div>
  );
}
