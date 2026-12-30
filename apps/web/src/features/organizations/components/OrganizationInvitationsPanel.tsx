import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrganizationInvitation } from '@event-platform/shared';
import { Check, Copy, LoaderCircle, Mail, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';
import { formatDate, invitationStatusLabel, invitationStatusVariant } from '../labels';

interface OrganizationInvitationsPanelProps {
  organizationId: string;
  writable: boolean;
}

export function OrganizationInvitationsPanel({
  organizationId,
  writable,
}: OrganizationInvitationsPanelProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [manualCopyUrl, setManualCopyUrl] = useState<string | null>(null);

  const invitationsQuery = useQuery({
    queryKey: ['organization', organizationId, 'invitations'],
    queryFn: async () => {
      const response = await apiFetch<{ items: OrganizationInvitation[] }>(
        `/organizations/${organizationId}/invitations`,
      );
      return response.data.items;
    },
  });

  const revokeMutation = useMutation({
    mutationFn: async (invitationId: string) => {
      await apiFetch(`/organizations/${organizationId}/invitations/${invitationId}`, {
        method: 'DELETE',
      });
    },
    onSuccess: () => {
      toast.success('Undangan berhasil dicabut.');
      void queryClient.invalidateQueries({
        queryKey: ['organization', organizationId, 'invitations'],
      });
    },
  });

  const copyLinkMutation = useMutation({
    mutationFn: async (invitationId: string) => {
      const response = await apiFetch<{ inviteUrl: string }>(
        `/organizations/${organizationId}/invitations/${invitationId}/link`,
      );
      return { invitationId, inviteUrl: response.data.inviteUrl };
    },
    onSuccess: async ({ invitationId, inviteUrl }) => {
      try {
        await navigator.clipboard.writeText(inviteUrl);
        setCopiedId(invitationId);
        setManualCopyUrl(null);
        toast.success('Tautan undangan disalin.');
      } catch {
        setCopiedId(null);
        setManualCopyUrl(inviteUrl);
        toast.error('Clipboard tidak tersedia. Salin tautan secara manual.');
      }
    },
    onError: (mutationError) => {
      toast.error(
        mutationError instanceof ApiError
          ? mutationError.message
          : 'Gagal mengambil tautan undangan.',
      );
    },
  });

  const errorMessage =
    revokeMutation.error instanceof ApiError ? revokeMutation.error.message : null;

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-slate-100 p-6">
        <h2 className="text-base font-semibold text-slate-900">Undangan organisasi</h2>
        <p className="mt-1 text-sm text-slate-500">
          Undangan yang berstatus pending dapat disalin tautannya atau dicabut selama belum
          diterima.
        </p>
      </div>

      {errorMessage ? (
        <p className="m-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {errorMessage}
        </p>
      ) : null}

      {manualCopyUrl ? (
        <div className="border-b border-slate-100 bg-slate-50/70 p-4">
          <label
            htmlFor="organization-invitation-manual-url"
            className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500"
          >
            Salin tautan undangan secara manual
          </label>
          <input
            id="organization-invitation-manual-url"
            readOnly
            value={manualCopyUrl}
            className="mt-2 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600"
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      ) : null}

      {invitationsQuery.isPending ? (
        <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
          Memuat undangan...
        </div>
      ) : invitationsQuery.isError ? (
        <div className="p-6">
          <p className="text-sm text-rose-700">Gagal memuat undangan.</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={() => void invitationsQuery.refetch()}
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            Coba lagi
          </Button>
        </div>
      ) : invitationsQuery.data && invitationsQuery.data.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-[0.12em] text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Email
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Role
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Kedaluwarsa
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invitationsQuery.data.map((invitation) => (
                <tr key={invitation.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Mail className="size-4 text-slate-400" aria-hidden="true" />
                      <span className="font-medium text-slate-800">{invitation.email}</span>
                    </div>
                    {invitation.invitedBy ? (
                      <p className="mt-0.5 text-xs text-slate-400">
                        Diundang oleh {invitation.invitedBy.name}
                      </p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{invitation.roleName}</td>
                  <td className="px-4 py-3">
                    <Badge variant={invitationStatusVariant[invitation.status]}>
                      {invitationStatusLabel[invitation.status]}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {formatDate(invitation.expiresAt)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {invitation.status === 'pending' ? (
                      <div className="flex flex-wrap items-center justify-end gap-3">
                        <button
                          type="button"
                          disabled={copyLinkMutation.isPending}
                          onClick={() => copyLinkMutation.mutate(invitation.id)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {copyLinkMutation.isPending &&
                          copyLinkMutation.variables === invitation.id ? (
                            <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                          ) : copiedId === invitation.id ? (
                            <Check className="size-3.5" aria-hidden="true" />
                          ) : (
                            <Copy className="size-3.5" aria-hidden="true" />
                          )}
                          {copiedId === invitation.id ? 'Tersalin' : 'Salin tautan'}
                        </button>
                        <button
                          type="button"
                          disabled={!writable || revokeMutation.isPending}
                          onClick={() => revokeMutation.mutate(invitation.id)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                          Cabut
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          icon={Mail}
          title="Belum ada undangan"
          description="Undangan yang dibuat owner akan muncul di sini beserta status dan masa berlakunya."
          className="m-4 border-0 bg-transparent"
        />
      )}
    </Card>
  );
}
