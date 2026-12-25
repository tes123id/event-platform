import { useQuery } from '@tanstack/react-query';
import type { OrganizationDetail } from '@event-platform/shared';
import { PERMISSION_KEYS } from '@event-platform/shared';
import {
  ArrowLeft,
  Building2,
  LoaderCircle,
  Mail,
  Settings2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { PageHeader } from '../../../components/ui/PageHeader';
import { apiFetch, ApiError } from '../../../lib/api';
import { OrganizationInvitationsPanel } from '../components/OrganizationInvitationsPanel';
import { OrganizationParticipantsPanel } from '../components/OrganizationParticipantsPanel';
import { OrganizationMembersPanel } from '../components/OrganizationMembersPanel';
import { OrganizationProfilePanel } from '../components/OrganizationProfilePanel';
import { OrganizationRolesPanel } from '../components/OrganizationRolesPanel';
import {
  formatDate,
  displayRoleName,
  organizationStatusLabel,
  organizationStatusVariant,
} from '../labels';

type Tab = 'profile' | 'members' | 'invitations' | 'roles' | 'participants';

export function OrganizationDetailPage() {
  const { orgId } = useParams<{ orgId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const tab: Tab =
    tabParam === 'members' ||
    tabParam === 'invitations' ||
    tabParam === 'roles' ||
    tabParam === 'participants'
      ? tabParam
      : 'profile';

  function setTab(next: Tab) {
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current);
        if (next === 'profile') {
          params.delete('tab');
        } else {
          params.set('tab', next);
        }
        return params;
      },
      { replace: true },
    );
  }

  const organizationQuery = useQuery({
    queryKey: ['organization', orgId],
    queryFn: async (): Promise<OrganizationDetail> => {
      const response = await apiFetch<{ organization: OrganizationDetail }>(
        `/organizations/${orgId}`,
      );
      return response.data.organization;
    },
    enabled: Boolean(orgId),
    retry: false,
  });

  if (!orgId) {
    return null;
  }

  if (organizationQuery.isPending) {
    return (
      <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
        <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
        Memuat organisasi...
      </Card>
    );
  }

  if (organizationQuery.isError || !organizationQuery.data) {
    const message =
      organizationQuery.error instanceof ApiError
        ? organizationQuery.error.message
        : 'Organisasi tidak ditemukan atau Anda tidak memiliki akses.';

    return (
      <Card className="p-6">
        <h1 className="text-lg font-semibold text-slate-900">Tidak dapat membuka organisasi</h1>
        <p className="mt-2 text-sm text-slate-500">{message}</p>
        <Link
          to="/app/organizations"
          className={buttonClasses({ variant: 'secondary', className: 'mt-4' })}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Kembali ke organisasi
        </Link>
      </Card>
    );
  }

  const organization = organizationQuery.data;
  const canManage = organization.permissions.includes(PERMISSION_KEYS.MEMBER_MANAGE);
  const canEdit = organization.permissions.includes(PERMISSION_KEYS.ORGANIZATION_MANAGE);
  const canMergeParticipants = organization.permissions.includes(PERMISSION_KEYS.PARTICIPANT_MERGE);
  const activeTab: Tab =
    ((tab === 'members' || tab === 'invitations' || tab === 'roles') && !canManage) ||
    (tab === 'participants' && !canMergeParticipants)
      ? 'profile'
      : tab;

  const tabs: Array<{ id: Tab; label: string; icon: typeof Settings2 }> = [
    { id: 'profile', label: 'Profil', icon: Settings2 },
    ...(canManage
      ? [
          { id: 'members' as const, label: 'Anggota', icon: Users },
          { id: 'invitations' as const, label: 'Undangan', icon: Mail },
          { id: 'roles' as const, label: 'Role kustom', icon: ShieldCheck },
        ]
      : []),
    ...(canMergeParticipants
      ? [{ id: 'participants' as const, label: 'Peserta', icon: Users }]
      : []),
  ];

  return (
    <div className="space-y-6">
      <Link
        to="/app/organizations"
        className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Semua organisasi
      </Link>

      <PageHeader
        eyebrow="Organisasi"
        title={organization.name}
        description={organization.description || 'Belum ada deskripsi organisasi.'}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={organizationStatusVariant[organization.status]}>
              {organizationStatusLabel[organization.status]}
            </Badge>
            {organization.membership ? (
              <Badge variant="brand">
                {displayRoleName(organization.membership.roleKey, organization.membership.roleName)}
              </Badge>
            ) : null}
          </div>
        }
      />

      {organization.status !== 'active' ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-800">
          Organisasi ini berstatus <strong>{organization.status}</strong>. Pengelolaan anggota dan
          profil dinonaktifkan sampai admin mengaktifkan kembali.
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Building2 className="size-4 text-brand-600" aria-hidden="true" />
            Slug
          </div>
          <p className="mt-2 font-mono text-sm text-slate-900">/{organization.slug}</p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <ShieldCheck className="size-4 text-emerald-600" aria-hidden="true" />
            Akses Anda
          </div>
          <p className="mt-2 text-sm font-medium text-slate-900">
            {organization.membership
              ? displayRoleName(organization.membership.roleKey, organization.membership.roleName)
              : '—'}
          </p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Users className="size-4 text-sky-600" aria-hidden="true" />
            Dibuat
          </div>
          <p className="mt-2 text-sm font-medium text-slate-900">
            {formatDate(organization.createdAt)}
          </p>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-px">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`inline-flex items-center gap-2 rounded-t-lg border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              activeTab === item.id
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <item.icon className="size-4" aria-hidden="true" />
            {item.label}
          </button>
        ))}
      </div>

      {activeTab === 'profile' ? (
        <OrganizationProfilePanel
          key={organization.id}
          organization={organization}
          canEdit={canEdit}
        />
      ) : null}

      {activeTab === 'members' && canManage ? (
        <OrganizationMembersPanel key={organization.id} organization={organization} />
      ) : null}

      {activeTab === 'invitations' && canManage ? (
        <OrganizationInvitationsPanel
          key={organization.id}
          organizationId={organization.id}
          writable={organization.status === 'active'}
        />
      ) : null}

      {activeTab === 'roles' && canManage ? (
        <OrganizationRolesPanel
          key={organization.id}
          organizationId={organization.id}
          writable={organization.status === 'active'}
        />
      ) : null}

      {activeTab === 'participants' && canMergeParticipants ? (
        <OrganizationParticipantsPanel key={organization.id} organizationId={organization.id} />
      ) : null}
    </div>
  );
}
