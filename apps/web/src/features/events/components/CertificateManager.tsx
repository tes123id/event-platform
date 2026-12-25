import type {
  CertificateDashboard,
  EventCertificate,
  EventCertificateSettings,
  EventDetail,
  IssueCertificatesResult,
} from '@event-platform/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  CheckCircle2,
  Copy,
  ExternalLink,
  LoaderCircle,
  RefreshCw,
  Users,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Input } from '../../../components/ui/Input';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';

interface CertificateManagerProps {
  event: EventDetail;
}

function certificateUrl(code: string): string {
  return `${window.location.origin}/certificates/${code}`;
}

export function CertificateManager({ event }: CertificateManagerProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [issueTargets, setIssueTargets] = useState<string[] | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<EventCertificate | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const dashboardQuery = useQuery({
    queryKey: ['event', event.id, 'certificates'],
    queryFn: async (): Promise<CertificateDashboard> => {
      const response = await apiFetch<{ dashboard: CertificateDashboard }>(
        `/events/${event.id}/certificates`,
      );
      return response.data.dashboard;
    },
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['event', event.id, 'certificates'] });
  };

  const saveMutation = useMutation({
    mutationFn: async (settings: EventCertificateSettings) => {
      await apiFetch(`/events/${event.id}/certificates/settings`, {
        method: 'PATCH',
        body: JSON.stringify(settings),
      });
    },
    onSuccess: () => {
      toast.success('Pengaturan sertifikat disimpan.');
      refresh();
    },
  });

  const issueMutation = useMutation({
    mutationFn: async (registrationIds: string[]): Promise<IssueCertificatesResult> => {
      const response = await apiFetch<{ result: IssueCertificatesResult }>(
        `/events/${event.id}/certificates/issue`,
        {
          method: 'POST',
          body: JSON.stringify({ registrationIds }),
        },
      );
      return response.data.result;
    },
    onSuccess: (result) => {
      setIssueTargets(null);
      toast.success(
        `${result.issued} sertifikat diterbitkan${result.skipped ? `, ${result.skipped} dilewati` : ''}${result.failed ? `, ${result.failed} gagal` : ''}.`,
      );
      refresh();
    },
  });

  const revokeMutation = useMutation({
    mutationFn: async (input: { certificateId: string; reason: string }) => {
      await apiFetch(`/events/${event.id}/certificates/${input.certificateId}/revoke`, {
        method: 'POST',
        body: JSON.stringify({ reason: input.reason }),
      });
    },
    onSuccess: () => {
      setRevokeTarget(null);
      toast.success('Sertifikat dicabut.');
      refresh();
    },
  });

  async function copyCertificate(code: string) {
    try {
      await navigator.clipboard.writeText(certificateUrl(code));
      setCopiedCode(code);
    } catch {
      setCopiedCode(null);
    }
  }

  if (dashboardQuery.isPending) {
    return (
      <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
        <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
        Memuat sertifikat...
      </Card>
    );
  }

  if (dashboardQuery.isError || !dashboardQuery.data) {
    return (
      <Card className="p-6">
        <p className="text-sm text-rose-700">
          {dashboardQuery.error instanceof ApiError
            ? dashboardQuery.error.message
            : 'Gagal memuat sertifikat event.'}
        </p>
        <Button
          variant="secondary"
          size="sm"
          className="mt-3"
          onClick={() => void dashboardQuery.refetch()}
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          Coba lagi
        </Button>
      </Card>
    );
  }

  const dashboard = dashboardQuery.data;
  const eligibleWithoutCertificate = dashboard.candidates.filter(
    (candidate) => candidate.eligible && !candidate.certificate,
  );
  const settings = dashboard.settings;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Registrasi confirmed', value: dashboard.summary.confirmed, icon: Users },
          { label: 'Eligible', value: dashboard.summary.eligible, icon: CheckCircle2 },
          { label: 'Sertifikat terbit', value: dashboard.summary.issued, icon: Award },
          { label: 'Dicabut', value: dashboard.summary.revoked, icon: XCircle },
        ].map((item) => (
          <Card key={item.label} className="p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex size-9 items-center justify-center rounded-xl bg-slate-50 text-slate-600">
                <item.icon className="size-4" aria-hidden="true" />
              </span>
              <p className="text-2xl font-semibold text-slate-900">{item.value}</p>
            </div>
            <p className="mt-2 text-xs font-medium text-slate-500">{item.label}</p>
          </Card>
        ))}
      </div>

      <CertificateSettingsForm
        key={JSON.stringify(settings)}
        settings={settings}
        busy={saveMutation.isPending}
        error={saveMutation.error instanceof ApiError ? saveMutation.error.message : null}
        onSave={(next) => {
          saveMutation.mutate(next);
        }}
      />

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 p-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Peserta dan sertifikat</h2>
            <p className="mt-1 text-sm text-slate-500">
              Hanya registrasi confirmed yang memenuhi syarat kehadiran dapat menerima sertifikat.
            </p>
          </div>
          <Button
            size="sm"
            disabled={
              !settings.enabled ||
              eligibleWithoutCertificate.length === 0 ||
              issueMutation.isPending
            }
            onClick={() =>
              setIssueTargets(
                eligibleWithoutCertificate.map((candidate) => candidate.registrationId),
              )
            }
          >
            {issueMutation.isPending ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Award className="size-4" aria-hidden="true" />
            )}
            Terbitkan semua eligible
          </Button>
        </div>

        {!settings.enabled ? (
          <div className="border-b border-amber-100 bg-amber-50 px-5 py-3 text-sm text-amber-800">
            Sertifikat belum diaktifkan. Aktifkan pada pengaturan di atas sebelum menerbitkan.
          </div>
        ) : null}

        {dashboard.candidates.length === 0 ? (
          <EmptyState
            icon={Award}
            title="Belum ada peserta confirmed"
            description="Sertifikat dapat diterbitkan setelah ada registrasi yang dikonfirmasi dan memenuhi syarat kehadiran."
            className="m-4 border-0 bg-transparent"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-[0.12em] text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Peserta</th>
                  <th className="px-4 py-3 font-medium">Kehadiran</th>
                  <th className="px-4 py-3 font-medium">Kelayakan</th>
                  <th className="px-4 py-3 font-medium">Sertifikat</th>
                  <th className="px-4 py-3 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dashboard.candidates.map((candidate) => (
                  <tr key={candidate.registrationId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{candidate.participantName}</p>
                      <p className="text-xs text-slate-500">
                        {candidate.registrationNumber}
                        {candidate.participantEmail ? ` · ${candidate.participantEmail}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {candidate.requiredSessions > 0
                        ? `${candidate.attendedSessions}/${candidate.requiredSessions} sesi wajib`
                        : `${candidate.attendedSessions} sesi`}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={candidate.eligible ? 'success' : 'neutral'}>
                        {candidate.eligible ? 'Eligible' : 'Belum eligible'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      {candidate.certificate ? (
                        <Badge variant={candidate.certificate.revokedAt ? 'danger' : 'brand'}>
                          {candidate.certificate.revokedAt ? 'Dicabut' : 'Terbit'}
                        </Badge>
                      ) : (
                        <span className="text-xs text-slate-400">Belum</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-2">
                        {candidate.eligible && !candidate.certificate ? (
                          <button
                            type="button"
                            disabled={!settings.enabled || issueMutation.isPending}
                            onClick={() => setIssueTargets([candidate.registrationId])}
                            className="inline-flex cursor-pointer items-center rounded-md border border-brand-200 bg-brand-50 px-2.5 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Terbitkan
                          </button>
                        ) : null}
                        {candidate.certificate ? (
                          <>
                            <Link
                              to={`/certificates/${candidate.certificate.code}`}
                              target="_blank"
                              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <ExternalLink className="size-3.5" aria-hidden="true" />
                              Lihat
                            </Link>
                            <button
                              type="button"
                              onClick={() => void copyCertificate(candidate.certificate!.code)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <Copy className="size-3.5" aria-hidden="true" />
                              {copiedCode === candidate.certificate.code ? 'Tersalin' : 'Salin'}
                            </button>
                            {!candidate.certificate.revokedAt ? (
                              <button
                                type="button"
                                onClick={() => setRevokeTarget(candidate.certificate)}
                                className="inline-flex cursor-pointer items-center rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                Cabut
                              </button>
                            ) : null}
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(issueTargets)}
        title={
          issueTargets && issueTargets.length > 1
            ? `Terbitkan ${issueTargets.length} sertifikat?`
            : 'Terbitkan sertifikat?'
        }
        description="Sertifikat akan diterbitkan untuk peserta eligible. Tautan sertifikat dikirim ke email peserta jika tersedia."
        confirmLabel="Terbitkan"
        busy={issueMutation.isPending}
        error={issueMutation.error instanceof ApiError ? issueMutation.error.message : null}
        onClose={() => setIssueTargets(null)}
        onConfirm={() => {
          if (issueTargets) {
            issueMutation.mutate(issueTargets);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Cabut sertifikat?"
        description="Sertifikat tidak akan valid lagi saat diverifikasi. Tindakan ini tercatat di audit log."
        confirmLabel="Cabut sertifikat"
        variant="danger"
        busy={revokeMutation.isPending}
        error={revokeMutation.error instanceof ApiError ? revokeMutation.error.message : null}
        reason={{
          label: 'Alasan pencabutan',
          placeholder: 'Jelaskan alasan pencabutan (minimal 3 karakter)...',
          required: true,
          minLength: 3,
        }}
        onClose={() => setRevokeTarget(null)}
        onConfirm={(reason) => {
          if (revokeTarget && reason) {
            revokeMutation.mutate({ certificateId: revokeTarget.id, reason });
          }
        }}
      />
    </div>
  );
}

function CertificateSettingsForm(input: {
  settings: EventCertificateSettings;
  busy: boolean;
  error: string | null;
  onSave: (settings: EventCertificateSettings) => void;
}) {
  const [settings, setSettings] = useState(input.settings);

  function update<K extends keyof EventCertificateSettings>(
    key: K,
    value: EventCertificateSettings[K],
  ) {
    setSettings((current) => ({ ...current, [key]: value }));
  }

  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
          <Award className="size-5" aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-base font-semibold text-slate-900">Pengaturan sertifikat</h2>
          <p className="mt-1 text-sm text-slate-500">
            Sertifikat menggunakan snapshot data peserta dan event saat diterbitkan.
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <label className="flex items-center gap-2 text-sm text-slate-600 lg:col-span-2">
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(event) => update('enabled', event.target.checked)}
            className="size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          Aktifkan sertifikat untuk event ini
        </label>
        <Input
          label="Judul sertifikat"
          value={settings.title}
          onChange={(event) => update('title', event.target.value)}
          minLength={2}
          maxLength={150}
          required
        />
        <div className="space-y-1.5">
          <span className="block text-sm font-medium text-slate-700">Syarat kehadiran</span>
          <SearchableSelect
            value={settings.requirement}
            onChange={(value) =>
              update(
                'requirement',
                value === 'all_required_sessions' ? 'all_required_sessions' : 'any_attendance',
              )
            }
            options={[
              { value: 'any_attendance', label: 'Minimal satu sesi' },
              { value: 'all_required_sessions', label: 'Semua sesi wajib' },
            ]}
            searchPlaceholder="Cari syarat..."
            ariaLabel="Syarat kehadiran sertifikat"
          />
        </div>
        <Input
          label="Nama penanda tangan"
          value={settings.signatoryName}
          onChange={(event) => update('signatoryName', event.target.value)}
          maxLength={120}
          placeholder="Nama penanda tangan"
        />
        <Input
          label="Jabatan penanda tangan"
          value={settings.signatoryRole}
          onChange={(event) => update('signatoryRole', event.target.value)}
          maxLength={120}
          placeholder="Contoh: Ketua Penyelenggara"
        />
      </div>

      {input.error ? (
        <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {input.error}
        </p>
      ) : null}

      <div className="mt-4 flex justify-end">
        <Button
          disabled={input.busy || settings.title.trim().length < 2}
          onClick={() => input.onSave(settings)}
        >
          {input.busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : null}
          Simpan pengaturan
        </Button>
      </div>
    </Card>
  );
}
