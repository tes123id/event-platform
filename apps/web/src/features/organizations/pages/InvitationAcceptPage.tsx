import { useMutation } from '@tanstack/react-query';
import type { OrganizationDetail } from '@event-platform/shared';
import { ArrowRight, LoaderCircle, LogIn, LogOut, MailCheck, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button, buttonClasses } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { Logo } from '../../../components/ui/Logo';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';
import { useAuth } from '../../auth/AuthProvider';
import { clearExplicitLogout } from '../../auth/explicit-logout';
import { displayRoleName } from '../labels';

export function InvitationAcceptPage() {
  const { token } = useParams<{ token: string }>();
  const { user, isLoading, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [isSwitchingAccount, setIsSwitchingAccount] = useState(false);

  const acceptMutation = useMutation({
    mutationFn: async (): Promise<OrganizationDetail> => {
      const response = await apiFetch<{ organization: OrganizationDetail }>(
        `/invitations/${token}/accept`,
        { method: 'POST' },
      );
      return response.data.organization;
    },
    onSuccess: (organization) => {
      toast.success(`Anda bergabung dengan ${organization.name}.`);
    },
  });

  const errorMessage = acceptMutation.error
    ? acceptMutation.error instanceof ApiError
      ? acceptMutation.error.message
      : 'Gagal menerima undangan. Coba lagi.'
    : null;
  const isEmailMismatch =
    acceptMutation.error instanceof ApiError && acceptMutation.error.code === 'FORBIDDEN';

  async function handleSwitchAccount() {
    setIsSwitchingAccount(true);
    try {
      await logout();
      clearExplicitLogout();
      navigate('/login', {
        state: { from: `/invitations/${token}` },
        replace: true,
      });
    } catch {
      toast.error('Gagal keluar dari akun. Coba lagi.');
      setIsSwitchingAccount(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <Link to="/" className="text-sm font-medium text-slate-500 hover:text-slate-900">
            Beranda
          </Link>
        </div>
      </header>

      <main className="mx-auto flex max-w-xl flex-col items-center px-4 py-14 sm:px-6">
        <Card className="w-full p-7 sm:p-9">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
            <MailCheck className="size-6" aria-hidden="true" />
          </span>
          <Badge variant="brand" className="mt-5">
            Undangan organisasi
          </Badge>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">
            Bergabung dengan organisasi
          </h1>

          {isLoading ? (
            <div className="mt-6 flex items-center gap-2 text-sm text-slate-500">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Memeriksa sesi...
            </div>
          ) : acceptMutation.isSuccess ? (
            <div className="mt-5">
              <p className="text-sm leading-7 text-slate-600">
                Undangan diterima. Anda sekarang menjadi anggota organisasi ini.
              </p>
              <div className="mt-4 rounded-xl bg-slate-50 p-4">
                <p className="font-semibold text-slate-900">
                  {acceptMutation.data?.name ?? 'Organisasi'}
                </p>
                {acceptMutation.data?.membership ? (
                  <p className="mt-1 text-sm text-slate-500">
                    Role:{' '}
                    {displayRoleName(
                      acceptMutation.data.membership.roleKey,
                      acceptMutation.data.membership.roleName,
                    )}
                  </p>
                ) : null}
              </div>
              <Link
                to={`/app/organizations/${acceptMutation.data?.id ?? ''}`}
                className={buttonClasses({ className: 'mt-5' })}
              >
                Buka organisasi
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          ) : !user ? (
            <div className="mt-5">
              <p className="text-sm leading-7 text-slate-600">
                Masuk dengan email yang menerima undangan untuk melanjutkan. Jika belum memiliki
                akun, daftar terlebih dahulu dan tunggu persetujuan admin.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Link
                  to="/login"
                  state={{ from: `/invitations/${token}` }}
                  className={buttonClasses()}
                >
                  <LogIn className="size-4" aria-hidden="true" />
                  Masuk
                </Link>
                <Link to="/register" className={buttonClasses({ variant: 'secondary' })}>
                  Daftar penyelenggara
                </Link>
              </div>
            </div>
          ) : user.status !== 'approved' && !user.isSuperAdmin ? (
            <div className="mt-5">
              <p className="text-sm leading-7 text-slate-600">
                Akun Anda belum disetujui admin. Undangan dapat diterima setelah akun aktif.
              </p>
              <Link
                to="/account-status"
                className={buttonClasses({ variant: 'secondary', className: 'mt-4' })}
              >
                Lihat status akun
              </Link>
            </div>
          ) : (
            <div className="mt-5">
              <p className="text-sm leading-7 text-slate-600">
                Anda masuk sebagai <strong className="text-slate-900">{user.email}</strong>.
              </p>
              <p className="mt-1 text-sm leading-7 text-slate-600">
                Undangan ini hanya dapat diterima oleh akun dengan email yang diundang. Jika ini
                bukan akun yang diundang, gunakan akun lain.
              </p>

              {errorMessage ? (
                <div
                  role="alert"
                  className="mt-4 break-words rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm leading-6 text-rose-800"
                >
                  <p>{errorMessage}</p>
                  {isEmailMismatch ? (
                    <p className="mt-1 text-xs leading-5">
                      Keluar dari akun ini lalu masuk dengan akun yang emailnya diundang.
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div className="mt-5 flex flex-wrap items-center gap-2">
                <Button
                  onClick={() => acceptMutation.mutate()}
                  disabled={acceptMutation.isPending || isSwitchingAccount || !token}
                >
                  {acceptMutation.isPending ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="size-4" aria-hidden="true" />
                  )}
                  {acceptMutation.isPending ? 'Menerima...' : 'Terima Undangan'}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => void handleSwitchAccount()}
                  disabled={isSwitchingAccount || acceptMutation.isPending}
                >
                  {isSwitchingAccount ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <LogOut className="size-4" aria-hidden="true" />
                  )}
                  {isSwitchingAccount ? 'Keluar...' : 'Gunakan akun lain'}
                </Button>
              </div>
            </div>
          )}

          <p className="mt-6 text-xs leading-5 text-slate-400">
            Dengan menerima undangan, Anda menyetujui ketentuan penggunaan dan kebijakan privasi
            organisasi.
          </p>
        </Card>
      </main>
    </div>
  );
}
