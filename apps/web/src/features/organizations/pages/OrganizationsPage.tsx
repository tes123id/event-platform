import { useQuery } from '@tanstack/react-query';
import type { OrganizationSummary } from '@event-platform/shared';
import {
  ArrowRight,
  Building2,
  LoaderCircle,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PageHeader } from '../../../components/ui/PageHeader';
import { apiFetch } from '../../../lib/api';
import { useAuth } from '../../auth/AuthProvider';
import { displayRoleName, organizationStatusLabel, organizationStatusVariant } from '../labels';

type CreationAccess = {
  canCreateOrganization: boolean;
  maxOrganizations: number | null;
  ownedOrganizations: number;
  remainingOrganizations: number | null;
  maxActiveEvents: number | null;
};

export function OrganizationsPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();

  const organizationsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => {
      const response = await apiFetch<{ items: OrganizationSummary[] }>('/organizations');
      return response.data.items;
    },
  });

  const creationAccessQuery = useQuery({
    queryKey: ['organizations', 'creation-access'],
    queryFn: async () => {
      const response = await apiFetch<{ creationAccess: CreationAccess }>('/organizations/creation-access');
      return response.data.creationAccess;
    },
  });

  const creationAccess = creationAccessQuery.data;
  const organizations = organizationsQuery.data ?? [];
  const canCreateOrganization = Boolean(
    user?.isSuperAdmin || creationAccess?.canCreateOrganization || user?.canCreateOrganization,
  );
  // Hanya sembunyikan tombol jika data kuota sudah jelas menunjukkan limit habis.
  const limitReached = Boolean(
    !user?.isSuperAdmin &&
      creationAccessQuery.isSuccess &&
      creationAccess?.maxOrganizations !== null &&
      creationAccess?.maxOrganizations !== undefined &&
      (creationAccess.remainingOrganizations ?? 1) <= 0,
  );
  const showCreateButton = canCreateOrganization && !limitReached;

  if (searchParams.get('create') === '1' && (canCreateOrganization || user?.isSuperAdmin)) {
    return <Navigate to="/app/organizations/new" replace />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Organisasi"
        description="Kelola profil organisasi, anggota, undangan, dan role akses."
        actions={
          showCreateButton ? (
            <Link to="/app/organizations/new" className={buttonClasses()}>
              <Plus className="size-4" aria-hidden="true" />
              Buat Organisasi
            </Link>
          ) : undefined
        }
      />

      {!canCreateOrganization ? (
        <Card className="flex gap-3 border-amber-200 bg-amber-50 p-4">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
          <p className="text-sm leading-6 text-amber-800">
            Akun Anda belum memiliki izin platform untuk membuat organisasi. Hubungi Super Admin
            jika Anda ingin membuat organisasi baru.
          </p>
        </Card>
      ) : null}

      {canCreateOrganization && limitReached ? (
        <Card className="flex gap-3 border-amber-200 bg-amber-50 p-4">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
          <p className="text-sm leading-6 text-amber-800">
            Batas pembuatan organisasi Anda sudah tercapai ({creationAccess?.ownedOrganizations ?? 0}
            /{creationAccess?.maxOrganizations ?? 1}). Hubungi Super Admin untuk menambah kuota.
          </p>
        </Card>
      ) : null}

      {canCreateOrganization && creationAccessQuery.isSuccess && creationAccess && !user?.isSuperAdmin ? (
        <div className="flex flex-wrap gap-2">
          <Badge variant="neutral">
            Organisasi: {creationAccess.ownedOrganizations}
            {creationAccess.maxOrganizations === null ? ' / Unlimited' : ` / ${creationAccess.maxOrganizations}`}
          </Badge>
          <Badge variant="neutral">
            Batas event aktif: {creationAccess.maxActiveEvents === null ? 'Unlimited' : creationAccess.maxActiveEvents}
          </Badge>
        </div>
      ) : null}

      {organizationsQuery.isPending ? (
        <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
          Memuat organisasi...
        </Card>
      ) : organizationsQuery.isError ? (
        <Card className="p-6">
          <p className="text-sm text-rose-700">
            Gagal memuat organisasi. Pastikan API dan database berjalan.
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={() => void organizationsQuery.refetch()}
          >
            Coba lagi
          </Button>
        </Card>
      ) : organizations.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {organizations.map((organization) => (
            <Card key={organization.id} className="flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <span className="flex size-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <Building2 className="size-5" aria-hidden="true" />
                </span>
                <Badge variant={organizationStatusVariant[organization.status]}>
                  {organizationStatusLabel[organization.status]}
                </Badge>
              </div>
              <h2 className="mt-4 text-base font-semibold text-slate-900">{organization.name}</h2>
              <p className="mt-1 text-xs text-slate-400">/{organization.slug}</p>
              <p className="mt-2 line-clamp-2 min-h-10 text-sm leading-5 text-slate-500">
                {organization.description || 'Belum ada deskripsi organisasi.'}
              </p>
              <div className="mt-4 flex items-center gap-2">
                <Badge variant="brand">
                  {organization.membership
                    ? displayRoleName(
                        organization.membership.roleKey,
                        organization.membership.roleName,
                      )
                    : 'Member'}
                </Badge>
                <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                  <Users className="size-3.5" aria-hidden="true" />
                  {organization.membership?.status === 'active' ? 'Aktif' : 'Tidak aktif'}
                </span>
              </div>
              <Link
                to={`/app/organizations/${organization.id}`}
                className="mt-5 inline-flex cursor-pointer items-center gap-1 self-start rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Kelola organisasi
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Building2}
          title="Belum ada organisasi"
          description={
            showCreateButton
              ? 'Buat organisasi pertama untuk mulai mengelola event, anggota tim, dan akses operator.'
              : 'Anda belum menjadi anggota organisasi mana pun. Hubungi Super Admin untuk mendapatkan akses/kuota membuat organisasi.'
          }
          action={
            showCreateButton ? (
              <Link to="/app/organizations/new" className={buttonClasses({ size: 'sm' })}>
                <Plus className="size-4" aria-hidden="true" />
                Buat Organisasi
              </Link>
            ) : undefined
          }
        />
      )}

      <Card className="flex gap-3 p-4">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden="true" />
        <p className="text-xs leading-5 text-slate-500">
          Setiap organisasi memiliki batas data sendiri. Anggota hanya dapat melihat organisasi
          tempat ia terdaftar, dan aksi sensitif diperiksa di backend.
        </p>
      </Card>
    </div>
  );
}
