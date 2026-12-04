import { Clock3, LogOut, RefreshCw, ShieldAlert, ShieldX } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { Logo } from '../../../components/ui/Logo';
import { useAuth } from '../AuthProvider';

const statusContent = {
  pending: {
    icon: Clock3,
    badge: 'warning' as const,
    title: 'Akun menunggu persetujuan',
    description:
      'Pendaftaran Anda sudah diterima. Admin platform akan meninjau akun sebelum Anda dapat membuat organisasi dan event.',
  },
  rejected: {
    icon: ShieldX,
    badge: 'danger' as const,
    title: 'Pendaftaran ditolak',
    description:
      'Admin platform menolak pendaftaran ini. Anda masih dapat login untuk melihat status, tetapi belum dapat mengelola event.',
  },
  suspended: {
    icon: ShieldAlert,
    badge: 'neutral' as const,
    title: 'Akun ditangguhkan',
    description:
      'Akses akun ini sedang dibatasi. Hubungi admin platform jika Anda membutuhkan klarifikasi atau pemulihan akses.',
  },
} as const;

export function AccountStatusPage() {
  const { user, isLoading, logout, refresh } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Memeriksa status akun...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.status === 'approved' || user.isSuperAdmin) {
    return <Navigate to="/app" replace />;
  }

  const content = statusContent[user.status as keyof typeof statusContent];
  const reason = user.status === 'rejected' ? user.rejectionReason : user.suspensionReason;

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

      <main className="mx-auto flex max-w-2xl flex-col items-center px-4 py-14 sm:px-6">
        <Card className="w-full p-7 sm:p-9">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
            <content.icon className="size-6" aria-hidden="true" />
          </span>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Badge variant={content.badge}>{user.status}</Badge>
            <Badge variant="neutral">Akun penyelenggara</Badge>
          </div>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">
            {content.title}
          </h1>
          <p className="mt-2 text-sm leading-7 text-slate-500">{content.description}</p>

          <div className="mt-5 rounded-xl bg-slate-50 p-4 text-sm">
            <p className="font-medium text-slate-900">{user.name}</p>
            <p className="mt-0.5 text-slate-500">{user.email}</p>
            {reason ? (
              <p className="mt-3 border-t border-slate-200 pt-3 text-xs leading-5 text-slate-600">
                <span className="font-semibold text-slate-700">Catatan admin: </span>
                {reason}
              </p>
            ) : null}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={() => void refresh()}>
              <RefreshCw className="size-4" aria-hidden="true" />
              Cek status
            </Button>
            <Button variant="ghost" onClick={() => void logout()}>
              <LogOut className="size-4" aria-hidden="true" />
              Keluar
            </Button>
            <Link to="/" className="text-sm font-medium text-brand-600 hover:text-brand-700">
              Kembali ke beranda
            </Link>
          </div>
        </Card>
      </main>
    </div>
  );
}
