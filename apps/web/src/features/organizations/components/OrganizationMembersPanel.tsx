import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CustomRole,
  OrganizationDetail,
  OrganizationInvitation,
  OrganizationMember,
} from '@event-platform/shared';
import { INVITABLE_ROLE_KEYS, ROLE_KEYS } from '@event-platform/shared';
import {
  ArrowRightLeft,
  Check,
  Copy,
  LoaderCircle,
  Mail,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Input } from '../../../components/ui/Input';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { apiFetch, ApiError } from '../../../lib/api';
import { formatDate, initials, memberStatusVariant, roleLabel } from '../labels';

interface OrganizationMembersPanelProps {
  organization: OrganizationDetail;
}

export function OrganizationMembersPanel({ organization }: OrganizationMembersPanelProps) {
  const queryClient = useQueryClient();
  const writable = organization.status === 'active';
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<string>(ROLE_KEYS.ORG_MANAGER);
  const [inviteResult, setInviteResult] = useState<{
    invitation: OrganizationInvitation;
    inviteUrl: string;
    emailSent: boolean;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [transferMemberId, setTransferMemberId] = useState('');
  const [transferPassword, setTransferPassword] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<OrganizationMember | null>(null);

  const membersQuery = useQuery({
    queryKey: ['organization', organization.id, 'members'],
    queryFn: async () => {
      const response = await apiFetch<{ items: OrganizationMember[] }>(
        `/organizations/${organization.id}/members`,
      );
      return response.data.items;
    },
  });

  const rolesQuery = useQuery({
    queryKey: ['organization', organization.id, 'roles'],
    queryFn: async () => {
      const response = await apiFetch<{ items: CustomRole[] }>(
        `/organizations/${organization.id}/roles`,
      );
      return response.data.items;
    },
  });

  const inviteMutation = useMutation({
    mutationFn: async () => {
      const response = await apiFetch<{
        invitation: OrganizationInvitation;
        inviteUrl: string;
        emailSent: boolean;
      }>(`/organizations/${organization.id}/invitations`, {
        method: 'POST',
        body: JSON.stringify({ email: inviteEmail, roleKey: inviteRole }),
      });
      return response.data;
    },
    onSuccess: (data) => {
      setInviteResult(data);
      setInviteEmail('');
      setCopied(false);
      setNotice(
        data.emailSent
          ? 'Undangan dibuat dan email undangan sudah dikirim.'
          : 'Undangan dibuat. Email belum terkirim; bagikan tautan berikut secara manual.',
      );
      setError(null);
      void queryClient.invalidateQueries({
        queryKey: ['organization', organization.id, 'invitations'],
      });
    },
    onError: (mutationError) => {
      setNotice(null);
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal membuat undangan.',
      );
    },
  });

  const roleMutation = useMutation({
    mutationFn: async (input: { memberId: string; roleKey: string }) => {
      await apiFetch(`/organizations/${organization.id}/members/${input.memberId}`, {
        method: 'PATCH',
        body: JSON.stringify({ roleKey: input.roleKey }),
      });
    },
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({
        queryKey: ['organization', organization.id, 'members'],
      });
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal mengubah role anggota.',
      );
    },
  });

  const removeMutation = useMutation({
    mutationFn: async (memberId: string) => {
      await apiFetch(`/organizations/${organization.id}/members/${memberId}`, {
        method: 'DELETE',
      });
    },
    onSuccess: () => {
      setRemoveTarget(null);
      setError(null);
      void queryClient.invalidateQueries({
        queryKey: ['organization', organization.id, 'members'],
      });
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal menghapus anggota.',
      );
    },
  });

  const transferMutation = useMutation({
    mutationFn: async () => {
      await apiFetch(`/organizations/${organization.id}/transfer-owner`, {
        method: 'POST',
        body: JSON.stringify({
          memberId: transferMemberId,
          password: transferPassword,
        }),
      });
    },
    onSuccess: () => {
      setTransferMemberId('');
      setTransferPassword('');
      setNotice('Ownership berhasil dipindahkan. Halaman akan diperbarui.');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['organization', organization.id] });
      void queryClient.invalidateQueries({
        queryKey: ['organization', organization.id, 'members'],
      });
      void queryClient.invalidateQueries({ queryKey: ['organizations'] });
    },
    onError: (mutationError) => {
      setNotice(null);
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal memindahkan ownership.',
      );
    },
  });

  function submitInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    setError(null);
    inviteMutation.mutate();
  }

  async function copyInviteLink() {
    if (!inviteResult) {
      return;
    }

    try {
      await navigator.clipboard.writeText(inviteResult.inviteUrl);
      setCopied(true);
    } catch {
      setCopied(false);
      setError('Clipboard tidak tersedia. Salin tautan secara manual.');
    }
  }

  function confirmRemove(member: OrganizationMember) {
    setRemoveTarget(member);
  }

  function optionsForMember(member: OrganizationMember) {
    if (roleOptions.some((option) => option.value === member.roleKey)) {
      return roleOptions;
    }

    return [
      ...roleOptions,
      { value: member.roleKey, label: member.roleName, description: 'Role saat ini' },
    ];
  }

  function submitTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!transferMemberId || !transferPassword) {
      return;
    }
    setNotice(null);
    setError(null);
    transferMutation.mutate();
  }

  const members = membersQuery.data ?? [];
  const customRoles = rolesQuery.data ?? [];
  const roleOptions = [
    ...INVITABLE_ROLE_KEYS.map((roleKey) => ({
      value: roleKey,
      label: roleLabel[roleKey],
      description: 'Role sistem',
    })),
    ...customRoles.map((role) => ({
      value: role.key,
      label: role.name,
      description: 'Role kustom',
    })),
  ];
  const transferCandidates = members.filter(
    (member) => member.roleKey !== ROLE_KEYS.ORG_OWNER && member.status === 'active',
  );
  const busy =
    inviteMutation.isPending ||
    roleMutation.isPending ||
    removeMutation.isPending ||
    transferMutation.isPending;

  return (
    <div className="space-y-5">
      <Card className="p-6">
        <div className="flex items-start gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <UserPlus className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Undang anggota</h2>
            <p className="mt-1 text-sm text-slate-500">
              Anggota yang diundang harus login dengan email yang sama untuk menerima akses.
            </p>
          </div>
        </div>

        <form className="mt-5 grid gap-3 sm:grid-cols-[1fr_200px_auto]" onSubmit={submitInvite}>
          <Input
            label="Email anggota"
            type="email"
            value={inviteEmail}
            onChange={(event) => setInviteEmail(event.target.value)}
            placeholder="nama@email.com"
            required
            disabled={!writable || busy}
          />
          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-slate-700">Role</span>
            <SearchableSelect
              value={inviteRole}
              onChange={setInviteRole}
              options={roleOptions}
              searchPlaceholder="Cari role..."
              ariaLabel="Role undangan"
              disabled={!writable || busy}
            />
          </div>
          <div className="flex items-end">
            <Button type="submit" disabled={!writable || busy}>
              <Mail className="size-4" aria-hidden="true" />
              Undang
            </Button>
          </div>
        </form>

        {notice ? (
          <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        ) : null}

        {inviteResult ? (
          <div className="mt-4 rounded-xl border border-brand-100 bg-brand-50/60 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-brand-700">
              Tautan undangan
            </p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                readOnly
                value={inviteResult.inviteUrl}
                className="h-10 min-w-0 flex-1 rounded-lg border border-brand-200 bg-white px-3 text-xs text-slate-600"
                onFocus={(event) => event.currentTarget.select()}
              />
              <Button variant="secondary" size="md" onClick={() => void copyInviteLink()}>
                {copied ? (
                  <Check className="size-4 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Copy className="size-4" aria-hidden="true" />
                )}
                {copied ? 'Tersalin' : 'Salin'}
              </Button>
            </div>
            <p className="mt-1.5 text-xs text-brand-700/70">
              Berlaku sampai {formatDate(inviteResult.invitation.expiresAt)}.
            </p>
          </div>
        ) : null}
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Anggota organisasi</h2>
              <p className="mt-1 text-sm text-slate-500">
                Owner dapat mengubah role dan mencabut akses anggota.
              </p>
            </div>
            <Badge variant="neutral">{members.length} anggota</Badge>
          </div>
        </div>

        {membersQuery.isPending ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
            <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
            Memuat anggota...
          </div>
        ) : membersQuery.isError ? (
          <div className="p-6">
            <p className="text-sm text-rose-700">Gagal memuat anggota organisasi.</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => void membersQuery.refetch()}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              Coba lagi
            </Button>
          </div>
        ) : members.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-[0.12em] text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Anggota
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Role
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Bergabung
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {members.map((member) => {
                  const isOwner = member.roleKey === ROLE_KEYS.ORG_OWNER;

                  return (
                    <tr key={member.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-xs font-semibold text-brand-700">
                            {initials(member.name)}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900">{member.name}</p>
                            <p className="truncate text-xs text-slate-500">{member.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {isOwner ? (
                          <Badge variant="brand">
                            <ShieldCheck className="size-3" aria-hidden="true" />
                            Owner
                          </Badge>
                        ) : (
                          <SearchableSelect
                            value={member.roleKey}
                            onChange={(value) =>
                              roleMutation.mutate({
                                memberId: member.id,
                                roleKey: value,
                              })
                            }
                            options={optionsForMember(member)}
                            searchPlaceholder="Cari role..."
                            ariaLabel={`Role ${member.name}`}
                            disabled={!writable || busy}
                            size="sm"
                            className="w-40"
                          />
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={memberStatusVariant[member.status]}>{member.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {formatDate(member.joinedAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {isOwner ? (
                          <span className="text-xs text-slate-400">Owner</span>
                        ) : (
                          <button
                            type="button"
                            disabled={!writable || busy}
                            onClick={() => confirmRemove(member)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                            Hapus
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={Users}
            title="Belum ada anggota"
            description="Undang anggota pertama untuk membantu mengelola event."
            className="m-4 border-0 bg-transparent"
          />
        )}
      </Card>

      {transferCandidates.length > 0 ? (
        <Card className="p-6">
          <div className="flex items-start gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <ArrowRightLeft className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Transfer ownership</h2>
              <p className="mt-1 text-sm text-slate-500">
                Pindahkan ownership ke anggota aktif. Anda akan menjadi manager setelah proses ini.
              </p>
            </div>
          </div>

          <form className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={submitTransfer}>
            <div className="space-y-1.5">
              <span className="block text-sm font-medium text-slate-700">Anggota tujuan</span>
              <SearchableSelect
                value={transferMemberId}
                onChange={setTransferMemberId}
                options={[
                  { value: '', label: 'Pilih anggota' },
                  ...transferCandidates.map((member) => ({
                    value: member.id,
                    label: member.name,
                    description: member.roleName,
                  })),
                ]}
                placeholder="Pilih anggota"
                searchPlaceholder="Cari anggota..."
                ariaLabel="Anggota tujuan transfer"
                disabled={!writable || busy}
              />
            </div>
            <Input
              label="Password Anda"
              type="password"
              value={transferPassword}
              onChange={(event) => setTransferPassword(event.target.value)}
              placeholder="Konfirmasi password"
              required
              disabled={!writable || busy}
            />
            <div className="flex items-end">
              <Button type="submit" variant="secondary" disabled={!writable || busy}>
                {transferMutation.isPending ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ArrowRightLeft className="size-4" aria-hidden="true" />
                )}
                Transfer
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="Hapus anggota?"
        description={
          removeTarget
            ? `${removeTarget.name} akan dihapus dari organisasi dan aksesnya dicabut.`
            : undefined
        }
        confirmLabel="Hapus anggota"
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
