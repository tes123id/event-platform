import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { OrganizationDetail, OrganizationSummary } from '@event-platform/shared';
import { CheckCircle2, LoaderCircle, Save } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { Input } from '../../../components/ui/Input';
import { Textarea } from '../../../components/ui/Textarea';
import { apiFetch, ApiError } from '../../../lib/api';

interface OrganizationProfilePanelProps {
  organization: OrganizationDetail;
  canEdit: boolean;
}

export function OrganizationProfilePanel({ organization, canEdit }: OrganizationProfilePanelProps) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(organization.name);
  const [description, setDescription] = useState(organization.description ?? '');
  const [contactEmail, setContactEmail] = useState(organization.contactEmail ?? '');
  const [logoUrl, setLogoUrl] = useState(organization.logoUrl ?? '');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const response = await apiFetch<{ organization: OrganizationSummary }>(
        `/organizations/${organization.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim() || null,
            contactEmail: contactEmail.trim() || null,
            logoUrl: logoUrl.trim() || null,
          }),
        },
      );
      return response.data.organization;
    },
    onSuccess: () => {
      setError(null);
      setSuccess(true);
      void queryClient.invalidateQueries({ queryKey: ['organization', organization.id] });
      void queryClient.invalidateQueries({ queryKey: ['organizations'] });
    },
    onError: (mutationError) => {
      setSuccess(false);
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : 'Gagal menyimpan perubahan organisasi.',
      );
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(false);
    saveMutation.mutate();
  }

  const disabled = !canEdit || organization.status !== 'active' || saveMutation.isPending;

  return (
    <Card className="p-6">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Profil organisasi</h2>
        <p className="mt-1 text-sm text-slate-500">
          Informasi ini tampil pada halaman publik dan komunikasi ke peserta.
        </p>
      </div>

      {organization.status !== 'active' ? (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-800">
          Organisasi berstatus <strong>{organization.status}</strong>. Perubahan dinonaktifkan
          sampai admin mengaktifkan kembali organisasi.
        </div>
      ) : null}

      <form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit}>
        <div className="sm:col-span-2">
          <Input
            label="Nama organisasi"
            value={name}
            onChange={(event) => setName(event.target.value)}
            minLength={2}
            maxLength={120}
            disabled={disabled}
            required
          />
        </div>
        <Input
          label="Email kontak"
          type="email"
          value={contactEmail}
          onChange={(event) => setContactEmail(event.target.value)}
          placeholder="halo@organisasi.id"
          disabled={disabled}
          hint="Opsional"
        />
        <Input
          label="Logo URL"
          value={logoUrl}
          onChange={(event) => setLogoUrl(event.target.value)}
          placeholder="https://..."
          disabled={disabled}
          hint="Opsional"
        />
        <div className="sm:col-span-2">
          <Textarea
            label="Deskripsi"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={4}
            maxLength={2000}
            disabled={disabled}
            hint="Maksimal 2.000 karakter."
          />
        </div>

        <div className="sm:col-span-2 rounded-xl bg-slate-50 p-4 text-sm">
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">Slug</p>
          <p className="mt-1 font-mono text-slate-700">/{organization.slug}</p>
          <p className="mt-2 text-xs text-slate-500">
            Slug menjadi identitas organisasi. Perubahan slug belum tersedia pada fase ini.
          </p>
        </div>

        {error ? (
          <p className="sm:col-span-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        ) : null}
        {success ? (
          <p className="sm:col-span-2 inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            <CheckCircle2 className="size-4" aria-hidden="true" />
            Perubahan berhasil disimpan.
          </p>
        ) : null}

        {canEdit ? (
          <div className="sm:col-span-2 flex justify-end">
            <Button type="submit" disabled={disabled}>
              {saveMutation.isPending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="size-4" aria-hidden="true" />
              )}
              Simpan Perubahan
            </Button>
          </div>
        ) : (
          <p className="sm:col-span-2 text-xs text-slate-500">
            Hanya owner yang dapat mengubah profil organisasi.
          </p>
        )}
      </form>
    </Card>
  );
}
