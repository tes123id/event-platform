import type { OrganizationSummary } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import { Building2, ChevronRight, ShieldCheck, UserCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PageHeader } from '../../../components/ui/PageHeader';
import { apiFetch } from '../../../lib/api';
import { useAuth } from '../../auth/AuthProvider';
import { displayRoleName } from '../../organizations/labels';

export function WorkspaceSettingsPage() {
  const { user } = useAuth();

  const organizationsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => {
      const response = await apiFetch<{ items: OrganizationSummary[] }>('/organizations');
      return response.data.items;
    },
  });

  const organizations = organizationsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Pengaturan"
        description="Kelola profil akun dan pengaturan organisasi yang Anda ikuti."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <div className="flex items-center gap-2">
            <UserCircle2 className="size-5 text-brand-600" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">Akun</h2>
          </div>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            {user?.name} · {user?.email}
          </p>
          <Link
            to="/app/profile"
            className="mt-4 inline-flex cursor-pointer items-center gap-1 self-start rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Buka profil dan keamanan
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        </Card>

        <Card className="p-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-emerald-600" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">Keamanan</h2>
          </div>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            Sesi memakai cookie HttpOnly. Perubahan password tersedia melalui alur lupa password.
          </p>
          <Link
            to="/forgot-password"
            className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand-600 hover:text-brand-700"
          >
            Reset password
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-100 p-5">
          <Building2 className="size-5 text-brand-600" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">Organisasi</h2>
            <p className="mt-1 text-sm text-slate-500">
              Pengaturan profil, anggota, dan undangan dikelola per organisasi.
            </p>
          </div>
        </div>
        {organizations.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="Belum ada organisasi"
            description="Buat organisasi untuk membuka pengaturan workspace."
            className="m-4 border-0 bg-transparent"
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {organizations.map((organization) => (
              <Link
                key={organization.id}
                to={`/app/organizations/${organization.id}`}
                className="flex items-center justify-between gap-3 p-4 hover:bg-slate-50"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">{organization.name}</p>
                  <p className="text-xs text-slate-500">{organization.slug}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="neutral">
                    {organization.membership
                      ? displayRoleName(
                          organization.membership.roleKey,
                          organization.membership.roleName,
                        )
                      : 'Member'}
                  </Badge>
                  <ChevronRight className="size-4 text-slate-400" aria-hidden="true" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
