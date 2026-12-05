import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Input } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Textarea } from '../../../components/ui/Textarea';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';
import { useAuth } from '../../auth/AuthProvider';
import { displayRoleName, organizationStatusLabel, organizationStatusVariant } from '../labels';

export function OrganizationsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const canCreateOrganization = Boolean(user?.isSuperAdmin || user?.canCreateOrganization);
  const queryClient = useQueryClient();
  const toast = useToast();
  const [showCreate, setShowCreate] = useState(
    () => canCreateOrganization && searchParams.get('create') === '1',
  );
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const organizationsQuery = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => {
      const response = await apiFetch<{ items: OrganizationSummary[] }>('/organizations');
      return response.data.items;
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const response = await apiFetch<{ organization: OrganizationSummary }>('/organizations', {
        method: 'POST',
        body: JSON.stringify({
          name,
          description: description.trim() || undefined,
          contactEmail: contactEmail.trim() || undefined,
        }),
      });
      return response.data.organization;
    },
    onSuccess: (organization) => {
      toast.success('Organisasi berhasil dibuat.');
      void queryClient.invalidateQueries({ queryKey: ['organizations'] });
      navigate(`/app/organizations/${organization.id}`);
    },
    onError: (error) => {
      setFormError(
        error instanceof ApiError ? error.message : 'Gagal membuat organisasi. Coba lagi.',
      );
    },
  });

  function openCreateForm() {
    if (!canCreateOrganization) {
      return;
    }

    createMutation.reset();
    setFormError(null);
    setShowCreate(true);
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set('create', '1');
        return next;
      },
      { replace: true },
    );
  }

  function closeCreateForm() {
    setShowCreate(false);
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('create');
        return next;
      },
      { replace: true },
    );
  }

  function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    createMutation.mutate();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Organisasi"
        description="Buat organisasi, kelola profil, anggota, undangan, dan role akses."
        actions={
          canCreateOrganization && !showCreate ? (
            <Button onClick={openCreateForm}>
              <Plus className="size-4" aria-hidden="true" />
              Buat Organisasi
            </Button>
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

      {showCreate && canCreateOrganization ? (
        <Card className="p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Organisasi baru</h2>
              <p className="mt-1 text-sm text-slate-500">Anda akan menjadi owner organisasi ini.</p>
            </div>
            <Button variant="ghost" size="sm" onClick={closeCreateForm}>
              Tutup
            </Button>
          </div>

          <form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={handleCreate}>
            <div className="sm:col-span-2">
              <Input
                label="Nama organisasi"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Contoh: Komunitas Teknologi Nusantara"
                minLength={2}
                maxLength={120}
                required
              />
            </div>
            <Input
              label="Email kontak"
              type="email"
              value={contactEmail}
              onChange={(event) => setContactEmail(event.target.value)}
              placeholder="halo@organisasi.id"
              hint="Opsional"
            />
            <div className="hidden sm:block" />
            <div className="sm:col-span-2">
              <Textarea
                label="Deskripsi"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Ceritakan singkat tentang organisasi Anda..."
                rows={3}
                maxLength={2000}
                hint="Opsional, maksimal 2.000 karakter."
              />
            </div>

            {formError ? (
              <p className="sm:col-span-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                {formError}
              </p>
            ) : null}

            <div className="sm:col-span-2 flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={closeCreateForm}>
                Batal
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Membuat...' : 'Buat Organisasi'}
              </Button>
            </div>
          </form>
        </Card>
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
      ) : organizationsQuery.data && organizationsQuery.data.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {organizationsQuery.data.map((organization) => (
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
                className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:text-brand-700"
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
            canCreateOrganization
              ? 'Buat organisasi pertama untuk mulai mengelola event, anggota tim, dan akses operator.'
              : 'Anda belum menjadi anggota organisasi mana pun. Hubungi Super Admin untuk mendapatkan akses membuat organisasi.'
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
