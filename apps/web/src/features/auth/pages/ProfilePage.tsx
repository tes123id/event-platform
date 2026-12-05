import { Badge, type BadgeVariant } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Input } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { useAuth } from '../../auth/AuthProvider';
import { TwoFactorSettings } from '../components/TwoFactorSettings';
import type { UserStatus } from '@event-platform/shared';
import { useMutation } from '@tanstack/react-query';
import { KeyRound, LoaderCircle, LogOut, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, ApiError } from '../../../lib/api';

const statusLabels: Record<UserStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  suspended: 'Suspended',
};

const statusVariants: Record<UserStatus, BadgeVariant> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  suspended: 'neutral',
};

function initials(name: string): string {
  return name
    .split(' ')
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export function ProfilePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const changePasswordMutation = useMutation({
    mutationFn: async () => {
      const response = await apiFetch<{ message: string }>('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      return response.data;
    },
    onSuccess: (data) => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordError(null);
      setPasswordSuccess(data.message);
    },
  });

  if (!user) {
    return null;
  }

  function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (newPassword.length < 10) {
      setPasswordError('Password baru minimal 10 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Konfirmasi password baru tidak sama.');
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError('Password baru harus berbeda dari password saat ini.');
      return;
    }

    changePasswordMutation.mutate();
  }

  async function confirmLogout() {
    setLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  }

  const passwordMutationError =
    changePasswordMutation.error instanceof ApiError
      ? changePasswordMutation.error.message
      : changePasswordMutation.error
        ? 'Gagal memperbarui password.'
        : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Akun"
        title="Profil dan keamanan"
        description="Informasi akun yang sedang digunakan dan kontrol sesi."
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_0.9fr]">
        <Card className="p-6">
          <div className="flex items-start gap-4">
            <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-xl font-semibold text-brand-700">
              {initials(user.name)}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-xl font-semibold text-slate-900">{user.name}</h2>
              <p className="truncate text-sm text-slate-500">{user.email}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Badge variant={statusVariants[user.status]}>{statusLabels[user.status]}</Badge>
                {user.isSuperAdmin ? (
                  <Badge variant="brand">
                    <ShieldCheck className="size-3" aria-hidden="true" />
                    Super Admin
                  </Badge>
                ) : null}
              </div>
            </div>
          </div>

          <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-4">
              <dt className="text-xs text-slate-500">Terdaftar sejak</dt>
              <dd className="mt-1 font-medium text-slate-900">
                {new Intl.DateTimeFormat('id-ID', {
                  day: '2-digit',
                  month: 'long',
                  year: 'numeric',
                }).format(new Date(user.createdAt))}
              </dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <dt className="text-xs text-slate-500">Status akun</dt>
              <dd className="mt-1 font-medium text-slate-900">{statusLabels[user.status]}</dd>
            </div>
          </dl>
        </Card>

        <Card className="p-6">
          <div className="flex items-center gap-2">
            <KeyRound className="size-5 text-brand-600" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">Ubah password</h2>
          </div>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            Gunakan password yang kuat dan unik. Setelah diperbarui, sesi di perangkat lain akan
            dikeluarkan otomatis.
          </p>

          <form className="mt-4 space-y-3" onSubmit={submitPassword}>
            <Input
              label="Password saat ini"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
            />
            <Input
              label="Password baru"
              name="newPassword"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              hint="Minimal 10 karakter."
              minLength={10}
              required
            />
            <Input
              label="Konfirmasi password baru"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              minLength={10}
              required
            />

            {passwordError || passwordMutationError ? (
              <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                {passwordError ?? passwordMutationError}
              </p>
            ) : null}

            {passwordSuccess ? (
              <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                {passwordSuccess}
              </p>
            ) : null}

            <Button type="submit" disabled={changePasswordMutation.isPending}>
              {changePasswordMutation.isPending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <KeyRound className="size-4" aria-hidden="true" />
              )}
              Perbarui password
            </Button>
          </form>

          <div className="mt-6 border-t border-slate-100 pt-4">
            <h3 className="text-sm font-semibold text-slate-900">Sesi perangkat ini</h3>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Sesi memakai cookie HttpOnly. Logout akan mencabut sesi aktif pada perangkat ini.
            </p>
            <Button variant="secondary" className="mt-3" onClick={() => setLogoutDialogOpen(true)}>
              <LogOut className="size-4" aria-hidden="true" />
              Keluar dari sesi
            </Button>
          </div>
        </Card>
      </div>

      <TwoFactorSettings />

      <ConfirmDialog
        open={logoutDialogOpen}
        title="Keluar dari sesi?"
        description="Sesi pada perangkat ini akan dicabut. Anda perlu login kembali untuk mengakses akun."
        confirmLabel="Keluar dari sesi"
        variant="danger"
        busy={loggingOut}
        onClose={() => setLogoutDialogOpen(false)}
        onConfirm={() => void confirmLogout()}
      />
    </div>
  );
}
