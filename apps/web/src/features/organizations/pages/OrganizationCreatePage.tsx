import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrganizationSummary } from '@event-platform/shared';
import { ArrowLeft, Building2, LoaderCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { Input } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Textarea } from '../../../components/ui/Textarea';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';
import { useAuth } from '../../auth/AuthProvider';

type CreationAccess = {
  canCreateOrganization: boolean;
  maxOrganizations: number | null;
  ownedOrganizations: number;
  remainingOrganizations: number | null;
  maxActiveEvents: number | null;
};

export function OrganizationCreatePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const accessQuery = useQuery({
    queryKey: ['organizations', 'creation-access'],
    queryFn: async () => {
      const response = await apiFetch<{ creationAccess: CreationAccess }>('/organizations/creation-access');
      return response.data.creationAccess;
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
      setFormError(error instanceof ApiError ? error.message : 'Gagal membuat organisasi. Coba lagi.');
    },
  });

  const access = accessQuery.data;
  const canCreate = Boolean(user?.isSuperAdmin || access?.canCreateOrganization);
  const limitReached = Boolean(
    access && !user?.isSuperAdmin && access.maxOrganizations !== null && access.remainingOrganizations !== null && access.remainingOrganizations <= 0,
  );

  if (accessQuery.isPending) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        Memuat...
      </div>
    );
  }

  if (!canCreate) {
    return <Navigate to="/app/organizations" replace />;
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
        title="Buat Organisasi"
        description="Buat organisasi baru untuk mengelola event, anggota tim, dan akses operator."
        actions={
          <Link
            to="/app/organizations"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Kembali
          </Link>
        }
      />

      <Card className="max-w-2xl p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <Building2 className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900">Detail organisasi</p>
              <p className="text-xs text-slate-500">Informasi ini dapat diubah nanti.</p>
            </div>
          </div>
          {access && !user?.isSuperAdmin ? (
            <div className="flex flex-wrap gap-2">
              <Badge variant="neutral">
                Organisasi: {access.ownedOrganizations}
                {access.maxOrganizations === null ? ' / Unlimited' : ` / ${access.maxOrganizations}`}
              </Badge>
              <Badge variant="neutral">
                Event aktif: maks {access.maxActiveEvents === null ? 'Unlimited' : access.maxActiveEvents}
              </Badge>
            </div>
          ) : null}
        </div>

        {limitReached ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-medium">Batas pembuatan organisasi sudah tercapai.</p>
            <p className="mt-1 text-amber-800">
              Anda sudah memiliki {access?.ownedOrganizations ?? 0} dari {access?.maxOrganizations ?? 1} organisasi yang diizinkan.
              Hubungi admin platform untuk menambah kuota.
            </p>
          </div>
        ) : (
          <form onSubmit={handleCreate} className="space-y-4">
            <Input
              label="Nama organisasi"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={160}
              placeholder="Contoh: Komunitas Tech Bandung"
            />
            <Textarea
              label="Deskripsi"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="Opsional. Jelaskan organisasi Anda."
            />
            <Input
              label="Email kontak"
              type="email"
              value={contactEmail}
              onChange={(event) => setContactEmail(event.target.value)}
              placeholder="opsional@organisasi.id"
            />

            {formError ? (
              <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{formError}</p>
            ) : null}

            <div className="flex items-center gap-3">
              <Button type="submit" disabled={createMutation.isPending || name.trim().length < 2}>
                {createMutation.isPending ? 'Membuat...' : 'Buat Organisasi'}
              </Button>
              <Link to="/app/organizations" className="text-sm font-medium text-slate-600 hover:text-slate-900">
                Batal
              </Link>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
}
