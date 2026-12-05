import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CustomRole, CustomRolePermissionKey } from '@event-platform/shared';
import { CUSTOM_ROLE_PERMISSION_KEYS, CUSTOM_ROLE_PERMISSION_LABELS } from '@event-platform/shared';
import { LoaderCircle, Pencil, Plus, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Input } from '../../../components/ui/Input';
import { apiFetch, ApiError } from '../../../lib/api';

interface OrganizationRolesPanelProps {
  organizationId: string;
  writable: boolean;
}

const PERMISSION_GROUPS: Array<{
  title: string;
  keys: CustomRolePermissionKey[];
}> = [
  {
    title: 'Organisasi dan event',
    keys: [
      'organization.view',
      'event.create',
      'event.update',
      'event.publish',
      'event.archive',
      'session.manage',
      'staff.manage',
      'custom_field.manage',
    ],
  },
  {
    title: 'Peserta dan registrasi',
    keys: [
      'participant.manage',
      'participant.merge',
      'registration.manage',
      'registration.approve',
      'qr.reissue',
    ],
  },
  {
    title: 'Kehadiran',
    keys: ['attendance.scan', 'attendance.manual', 'attendance.correct'],
  },
  {
    title: 'Komunikasi dan laporan',
    keys: [
      'certificate.manage',
      'announcement.manage',
      'report.view',
      'report.export',
      'audit.view',
    ],
  },
];

const allowedPermissions = new Set<string>(CUSTOM_ROLE_PERMISSION_KEYS);

export function OrganizationRolesPanel({ organizationId, writable }: OrganizationRolesPanelProps) {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingRole, setEditingRole] = useState<CustomRole | null>(null);
  const [name, setName] = useState('');
  const [permissions, setPermissions] = useState<CustomRolePermissionKey[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<CustomRole | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rolesQuery = useQuery({
    queryKey: ['organization', organizationId, 'roles'],
    queryFn: async (): Promise<CustomRole[]> => {
      const response = await apiFetch<{ items: CustomRole[] }>(
        `/organizations/${organizationId}/roles`,
      );
      return response.data.items;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (): Promise<CustomRole> => {
      const body = JSON.stringify({ name: name.trim(), permissions });

      if (editingRole) {
        const response = await apiFetch<{ role: CustomRole }>(
          `/organizations/${organizationId}/roles/${editingRole.id}`,
          { method: 'PATCH', body },
        );
        return response.data.role;
      }

      const response = await apiFetch<{ role: CustomRole }>(
        `/organizations/${organizationId}/roles`,
        { method: 'POST', body },
      );
      return response.data.role;
    },
    onSuccess: (role) => {
      setNotice(
        editingRole
          ? `Role ${role.name} berhasil diperbarui.`
          : `Role ${role.name} berhasil dibuat.`,
      );
      setError(null);
      setShowForm(false);
      setEditingRole(null);
      setName('');
      setPermissions([]);
      void queryClient.invalidateQueries({ queryKey: ['organization', organizationId] });
      void queryClient.invalidateQueries({ queryKey: ['organizations'] });
    },
    onError: (mutationError) => {
      setNotice(null);
      setError(mutationError instanceof ApiError ? mutationError.message : 'Gagal menyimpan role.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (roleId: string) => {
      await apiFetch(`/organizations/${organizationId}/roles/${roleId}`, { method: 'DELETE' });
    },
    onSuccess: () => {
      setDeleteTarget(null);
      setNotice('Role berhasil dihapus.');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['organization', organizationId] });
      void queryClient.invalidateQueries({ queryKey: ['organizations'] });
    },
    onError: () => {
      setNotice(null);
    },
  });

  const roles = rolesQuery.data ?? [];
  const busy = saveMutation.isPending || deleteMutation.isPending;

  function startCreate() {
    setShowForm(true);
    setEditingRole(null);
    setName('');
    setPermissions(['organization.view']);
    setError(null);
    setNotice(null);
  }

  function startEdit(role: CustomRole) {
    setShowForm(true);
    setEditingRole(role);
    setName(role.name);
    setPermissions(
      role.permissions.filter((permission): permission is CustomRolePermissionKey =>
        allowedPermissions.has(permission),
      ),
    );
    setError(null);
    setNotice(null);
  }

  function closeForm() {
    setShowForm(false);
    setEditingRole(null);
    setName('');
    setPermissions([]);
    setError(null);
  }

  function togglePermission(permission: CustomRolePermissionKey) {
    setPermissions((current) =>
      current.includes(permission)
        ? current.filter((item) => item !== permission)
        : [...current, permission],
    );
  }

  function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    saveMutation.mutate();
  }

  const deleteError =
    deleteMutation.error instanceof ApiError ? deleteMutation.error.message : null;
  const canSubmit =
    name.trim().length >= 2 && permissions.length > 0 && permissions.includes('organization.view');

  return (
    <div className="space-y-5">
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Role kustom</h2>
              <p className="mt-1 text-sm text-slate-500">
                Buat role dengan izin granular untuk anggota organisasi. Role kustom tidak dapat
                mengelola anggota, role lain, atau pengaturan organisasi.
              </p>
            </div>
          </div>
          {!showForm ? (
            <Button onClick={startCreate} disabled={!writable || busy}>
              <Plus className="size-4" aria-hidden="true" />
              Buat role
            </Button>
          ) : null}
        </div>

        {notice ? (
          <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        ) : null}

        {showForm ? (
          <form className="mt-5 space-y-5" onSubmit={submitForm}>
            <div className="max-w-md">
              <Input
                label="Nama role"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Contoh: Koordinator Lapangan"
                minLength={2}
                maxLength={80}
                required
                disabled={busy}
              />
            </div>

            <div className="space-y-4">
              {PERMISSION_GROUPS.map((group) => (
                <fieldset key={group.title}>
                  <legend className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">
                    {group.title}
                  </legend>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {group.keys.map((permission) => (
                      <label
                        key={permission}
                        className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm transition-colors ${
                          permissions.includes(permission)
                            ? 'border-brand-200 bg-brand-50/60 text-brand-900'
                            : 'border-slate-200 text-slate-700 hover:border-slate-300'
                        } ${busy ? 'cursor-not-allowed opacity-60' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={permissions.includes(permission)}
                          onChange={() => togglePermission(permission)}
                          disabled={busy}
                          className="mt-0.5 size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                        />
                        <span>{CUSTOM_ROLE_PERMISSION_LABELS[permission]}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={!writable || busy || !canSubmit}>
                {saveMutation.isPending ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="size-4" aria-hidden="true" />
                )}
                {editingRole ? 'Simpan perubahan' : 'Buat role'}
              </Button>
              <Button type="button" variant="secondary" onClick={closeForm} disabled={busy}>
                Batal
              </Button>
              <span className="text-xs text-slate-400">{permissions.length} izin dipilih</span>
            </div>
          </form>
        ) : null}
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Daftar role kustom</h2>
              <p className="mt-1 text-sm text-slate-500">
                Role yang tersedia untuk undangan dan pengaturan anggota organisasi.
              </p>
            </div>
            <Badge variant="neutral">{roles.length} role</Badge>
          </div>
        </div>

        {rolesQuery.isPending ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
            <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
            Memuat role...
          </div>
        ) : rolesQuery.isError ? (
          <div className="p-6">
            <p className="text-sm text-rose-700">Gagal memuat role kustom.</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => void rolesQuery.refetch()}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              Coba lagi
            </Button>
          </div>
        ) : roles.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title="Belum ada role kustom"
            description="Buat role pertama untuk memberi akses yang lebih spesifik kepada anggota."
            className="m-4 border-0 bg-transparent"
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {roles.map((role) => (
              <div
                key={role.id}
                className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{role.name}</h3>
                    <Badge variant="brand">{role.permissions.length} izin</Badge>
                  </div>
                  <p className="mt-1 font-mono text-xs text-slate-400">{role.key}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {role.permissions.slice(0, 6).map((permission) => (
                      <span
                        key={permission}
                        className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600"
                      >
                        {CUSTOM_ROLE_PERMISSION_LABELS[permission as CustomRolePermissionKey] ??
                          permission}
                      </span>
                    ))}
                    {role.permissions.length > 6 ? (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
                        +{role.permissions.length - 6} izin lainnya
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => startEdit(role)}
                    disabled={!writable || busy}
                  >
                    <Pencil className="size-3.5" aria-hidden="true" />
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                    onClick={() => {
                      deleteMutation.reset();
                      setDeleteTarget(role);
                    }}
                    disabled={!writable || busy}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Hapus
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus role kustom?"
        description={
          deleteTarget
            ? `Role ${deleteTarget.name} akan dihapus. Role yang masih dipakai anggota atau undangan tidak dapat dihapus.`
            : undefined
        }
        confirmLabel="Hapus role"
        variant="danger"
        busy={deleteMutation.isPending}
        error={deleteError}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            deleteMutation.mutate(deleteTarget.id);
          }
        }}
      />
    </div>
  );
}
