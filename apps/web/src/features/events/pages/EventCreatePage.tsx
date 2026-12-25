import { useQuery } from '@tanstack/react-query';
import type { EventCategory, OrganizationSummary } from '@event-platform/shared';
import { PERMISSION_KEYS } from '@event-platform/shared';
import { Building2, LoaderCircle } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { PageHeader } from '../../../components/ui/PageHeader';
import { apiFetch } from '../../../lib/api';
import { EventForm } from '../components/EventForm';

type CreationAccess = {
  canCreateOrganization: boolean;
  maxOrganizations: number | null;
  ownedOrganizations: number;
  remainingOrganizations: number | null;
  maxActiveEvents: number | null;
};

export function EventCreatePage() {
  const [searchParams] = useSearchParams();
  const requestedOrgId = searchParams.get('org') ?? undefined;

  const organizationsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => {
      const response = await apiFetch<{ items: OrganizationSummary[] }>('/organizations');
      return response.data.items;
    },
  });

  const categoriesQuery = useQuery({
    queryKey: ['event-categories'],
    queryFn: async () => {
      const response = await apiFetch<{ items: EventCategory[] }>('/public/categories');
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

  if (organizationsQuery.isPending || categoriesQuery.isPending) {
    return (
      <Card className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
        <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
        Memuat data event...
      </Card>
    );
  }

  if (organizationsQuery.isError || categoriesQuery.isError) {
    return (
      <Card className="p-6">
        <p className="text-sm text-rose-700">Gagal memuat data organisasi atau kategori.</p>
      </Card>
    );
  }

  const manageableOrganizations = (organizationsQuery.data ?? []).filter((organization) =>
    organization.membership?.permissions.includes(PERMISSION_KEYS.EVENT_CREATE),
  );

  if (manageableOrganizations.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Event" title="Buat Event" />
        <EmptyState
          icon={Building2}
          title="Tidak ada organisasi yang dapat dikelola"
          description="Anda memerlukan izin membuat event pada salah satu organisasi."
          action={
            <Link to="/app/organizations" className={buttonClasses()}>
              Lihat organisasi
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Event"
        title="Buat Event"
        description="Ikuti tiga langkah: informasi, jadwal dan lokasi, lalu registrasi. Event akan dibuat sebagai draft."
        actions={
          creationAccessQuery.data ? (
            <Badge variant="neutral">
              Kuota event aktif: {creationAccessQuery.data.maxActiveEvents === null ? 'Unlimited' : `maks ${creationAccessQuery.data.maxActiveEvents}`}
            </Badge>
          ) : undefined
        }
      />
      <EventForm
        mode="create"
        organizations={manageableOrganizations}
        categories={categoriesQuery.data ?? []}
        initialOrganizationId={requestedOrgId}
      />
    </div>
  );
}
