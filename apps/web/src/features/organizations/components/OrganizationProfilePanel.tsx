import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { OrganizationDetail, OrganizationSummary } from '@event-platform/shared';
import { Building2, LoaderCircle, Save, Trash2, Upload } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Input } from '../../../components/ui/Input';
import { Textarea } from '../../../components/ui/Textarea';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, apiUpload, ApiError } from '../../../lib/api';
import { ImageCropDialog, type ImageCropSpec } from '../../events/components/ImageCropDialog';

interface OrganizationProfilePanelProps {
  organization: OrganizationDetail;
  canEdit: boolean;
}

const MAX_LOGO_SIZE = 5 * 1024 * 1024;
const LOGO_CROP_SPEC: ImageCropSpec = {
  width: 512,
  height: 512,
  title: 'Sesuaikan logo organisasi',
  maxPreviewWidth: '14rem',
  filePrefix: 'logo-organisasi',
};

export function OrganizationProfilePanel({ organization, canEdit }: OrganizationProfilePanelProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(organization.name);
  const [description, setDescription] = useState(organization.description ?? '');
  const [contactEmail, setContactEmail] = useState(organization.contactEmail ?? '');
  const [error, setError] = useState<string | null>(null);
  const [pendingLogoFile, setPendingLogoFile] = useState<File | null>(null);
  const [deleteLogoOpen, setDeleteLogoOpen] = useState(false);

  function invalidateOrganization() {
    void queryClient.invalidateQueries({ queryKey: ['organization', organization.id] });
    void queryClient.invalidateQueries({ queryKey: ['organizations'] });
  }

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
          }),
        },
      );
      return response.data.organization;
    },
    onSuccess: () => {
      setError(null);
      toast.success('Perubahan berhasil disimpan.');
      invalidateOrganization();
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : 'Gagal menyimpan perubahan organisasi.',
      );
    },
  });

  const logoUploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      const response = await apiUpload<{ organization: OrganizationSummary }>(
        `/organizations/${organization.id}/logo`,
        formData,
      );
      return response.data.organization;
    },
    onSuccess: () => {
      setPendingLogoFile(null);
      setError(null);
      toast.success('Logo organisasi berhasil diunggah.');
      invalidateOrganization();
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError
          ? mutationError.message
          : 'Gagal mengunggah logo organisasi.',
      );
    },
  });

  const logoDeleteMutation = useMutation({
    mutationFn: async () => {
      const response = await apiFetch<{ organization: OrganizationSummary }>(
        `/organizations/${organization.id}/logo`,
        { method: 'DELETE' },
      );
      return response.data.organization;
    },
    onSuccess: () => {
      setDeleteLogoOpen(false);
      setError(null);
      toast.success('Logo organisasi dihapus.');
      invalidateOrganization();
    },
    onError: (mutationError) => {
      const message =
        mutationError instanceof ApiError
          ? mutationError.message
          : 'Gagal menghapus logo organisasi.';
      setError(message);
    },
  });

  function handleLogoFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file) {
      return;
    }

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Logo harus berupa gambar PNG, JPG, atau WebP.');
      return;
    }

    if (file.size > MAX_LOGO_SIZE) {
      setError('Ukuran logo maksimal 5 MB.');
      return;
    }

    setError(null);
    setPendingLogoFile(file);
  }

  function closeLogoDialog() {
    if (logoUploadMutation.isPending) {
      return;
    }

    setPendingLogoFile(null);
    setError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    saveMutation.mutate();
  }

  const disabled = !canEdit || organization.status !== 'active' || saveMutation.isPending;
  const logoBusy = logoUploadMutation.isPending || logoDeleteMutation.isPending;
  const logoDisabled = !canEdit || organization.status !== 'active' || logoBusy;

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

        <div className="sm:col-span-2">
          <p className="text-sm font-medium text-slate-700">Logo organisasi</p>
          <div className="mt-1.5 flex flex-col gap-4 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center">
            <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              {organization.logoUrl ? (
                <img
                  src={organization.logoUrl}
                  alt={`Logo ${organization.name}`}
                  className="aspect-square size-full object-contain"
                />
              ) : (
                <Building2 className="size-8 text-slate-300" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs leading-5 text-slate-500">
                Opsional. Rasio logo 1:1 (persegi). Format PNG, JPG, atau WebP, maksimal 5 MB.
                Setelah dipilih, Anda dapat menyesuaikan posisi dan zoom logo.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  aria-label="Pilih file logo organisasi"
                  onChange={handleLogoFileChange}
                  disabled={logoDisabled}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => logoInputRef.current?.click()}
                  disabled={logoDisabled}
                >
                  {logoUploadMutation.isPending ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="size-4" aria-hidden="true" />
                  )}
                  {organization.logoUrl ? 'Ganti logo' : 'Unggah logo'}
                </Button>
                {organization.logoUrl ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                    onClick={() => {
                      logoDeleteMutation.reset();
                      setDeleteLogoOpen(true);
                    }}
                    disabled={logoDisabled}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    Hapus
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        <div className="sm:col-span-2">
          <Input
            label="Email kontak"
            type="email"
            value={contactEmail}
            onChange={(event) => setContactEmail(event.target.value)}
            placeholder="halo@organisasi.id"
            disabled={disabled}
            hint="Opsional"
          />
        </div>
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
            Slug menjadi identitas organisasi. Perubahan slug belum tersedia saat ini.
          </p>
        </div>

        {error ? (
          <p className="sm:col-span-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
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

      {pendingLogoFile ? (
        <ImageCropDialog
          key={`${pendingLogoFile.name}-${pendingLogoFile.size}-${pendingLogoFile.lastModified}`}
          spec={LOGO_CROP_SPEC}
          file={pendingLogoFile}
          busy={logoUploadMutation.isPending}
          error={error}
          onCancel={closeLogoDialog}
          onConfirm={(croppedFile) => {
            setError(null);
            logoUploadMutation.mutate(croppedFile);
          }}
        />
      ) : null}

      <ConfirmDialog
        open={deleteLogoOpen}
        title="Hapus logo organisasi?"
        description="Logo akan dihapus dari profil dan daftar organisasi. Anda dapat mengunggah logo baru kapan saja."
        confirmLabel="Hapus logo"
        variant="danger"
        busy={logoDeleteMutation.isPending}
        error={
          logoDeleteMutation.error instanceof ApiError ? logoDeleteMutation.error.message : null
        }
        onClose={() => {
          if (!logoDeleteMutation.isPending) {
            setDeleteLogoOpen(false);
          }
        }}
        onConfirm={() => logoDeleteMutation.mutate()}
      />
    </Card>
  );
}
