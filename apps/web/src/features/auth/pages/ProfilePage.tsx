import { Badge, type BadgeVariant } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { PageHeader } from '../../../components/ui/PageHeader';
import { useAuth } from '../../auth/AuthProvider';
import type { UserStatus } from '@event-platform/shared';
import { LogOut, ShieldCheck, UserCircle2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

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

  if (!user) {
    return null;
  }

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
            <UserCircle2 className="size-5 text-brand-600" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">Keamanan sesi</h2>
          </div>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            Sesi memakai cookie HttpOnly. Logout akan mencabut sesi aktif pada perangkat ini.
          </p>
          <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-500">
            Perubahan password dan daftar seluruh perangkat aktif akan tersedia pada fase keamanan
            akun berikutnya.
          </p>
          <Button
            variant="secondary"
            className="mt-4"
            onClick={() => {
              void logout().then(() => navigate('/login', { replace: true }));
            }}
          >
            <LogOut className="size-4" aria-hidden="true" />
            Keluar dari sesi
          </Button>
        </Card>
      </div>
    </div>
  );
}
