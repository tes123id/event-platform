import type { AuthUser, UserStatus } from '@event-platform/shared';
import { useMutation } from '@tanstack/react-query';
import {
  BadgeCheck,
  CheckCircle2,
  Fingerprint,
  KeyRound,
  LoaderCircle,
  LogOut,
  Mail,
  Phone,
  Save,
  Send,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Badge, type BadgeVariant } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Input } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';
import { cn } from '../../../lib/cn';
import { useAuth } from '../../auth/AuthProvider';
import { PasskeySettings } from '../components/PasskeySettings';
import { TwoFactorSettings } from '../components/TwoFactorSettings';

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

type ProfileTab = 'account' | 'password' | 'two-factor' | 'passkeys';

const tabs: Array<{
  id: ProfileTab;
  label: string;
  description: string;
  icon: typeof UserRound;
}> = [
  {
    id: 'account',
    label: 'Profil Akun',
    description: 'Nama, email, dan WhatsApp',
    icon: UserRound,
  },
  {
    id: 'password',
    label: 'Ubah Password',
    description: 'Kata sandi dan sesi',
    icon: KeyRound,
  },
  {
    id: 'passkeys',
    label: 'Passkey',
    description: 'Login biometrik perangkat',
    icon: Fingerprint,
  },
  {
    id: 'two-factor',
    label: 'Autentikasi 2FA',
    description: 'Authenticator dan email',
    icon: ShieldCheck,
  },
];

function tabFromParam(value: string | null): ProfileTab {
  if (value === 'password') {
    return 'password';
  }
  if (value === 'two-factor') {
    return 'two-factor';
  }
  if (value === 'passkeys') {
    return 'passkeys';
  }
  return 'account';
}

function initials(name: string): string {
  return name
    .split(' ')
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

export function ProfilePage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = tabFromParam(searchParams.get('tab'));

  function selectTab(nextTab: ProfileTab) {
    const params = new URLSearchParams(searchParams);

    if (nextTab === 'account') {
      params.delete('tab');
    } else {
      params.set('tab', nextTab);
    }

    setSearchParams(params, { replace: true });
  }

  if (!user) {
    return null;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Akun"
        title="Profil dan keamanan"
        description="Kelola identitas akun, keamanan login, dan verifikasi kontak."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">
        <nav aria-label="Menu profil dan keamanan" className="min-w-0 lg:sticky lg:top-24">
          <div className="flex gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-sm lg:flex-col">
            {tabs.map((item) => {
              const active = item.id === tab;

              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => selectTab(item.id)}
                  className={cn(
                    'flex min-w-44 items-start gap-3 rounded-xl px-3 py-3 text-left transition-colors lg:min-w-0',
                    active
                      ? 'bg-brand-50 text-brand-700'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                  )}
                >
                  <span
                    className={cn(
                      'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg',
                      active ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500',
                    )}
                  >
                    <item.icon className="size-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{item.label}</span>
                    <span
                      className={cn(
                        'mt-0.5 block text-xs',
                        active ? 'text-brand-600' : 'text-slate-400',
                      )}
                    >
                      {item.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </nav>

        <div className="min-w-0">
          {tab === 'account' ? <AccountTab user={user} /> : null}
          {tab === 'password' ? <PasswordTab /> : null}
          {tab === 'passkeys' ? <PasskeySettings /> : null}
          {tab === 'two-factor' ? (
            <TwoFactorSettings onOpenAccount={() => selectTab('account')} />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function AccountTab({ user }: { user: AuthUser }) {
  const { refresh } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);

  const [emailEditing, setEmailEditing] = useState(false);
  const [emailValue, setEmailValue] = useState(user.email);
  const [emailPassword, setEmailPassword] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [emailTarget, setEmailTarget] = useState<string | null>(null);
  const [emailPurpose, setEmailPurpose] = useState<'email_verify' | 'email_change'>('email_verify');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [verifyingEmail, setVerifyingEmail] = useState(false);

  const [phone, setPhone] = useState(user.phone ?? '');
  const [phoneCode, setPhoneCode] = useState('');
  const [phoneSent, setPhoneSent] = useState(false);
  const [phoneMessage, setPhoneMessage] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [savingPhone, setSavingPhone] = useState(false);
  const [sendingPhone, setSendingPhone] = useState(false);
  const [verifyingPhone, setVerifyingPhone] = useState(false);

  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNameError(null);

    if (name.trim().length < 2) {
      setNameError('Nama minimal 2 karakter.');
      return;
    }

    setSavingName(true);
    try {
      await apiFetch<{ user: AuthUser }>('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim() }),
      });
      await refresh();
      toast.success('Nama akun berhasil diperbarui.');
    } catch (error) {
      setNameError(errorMessage(error, 'Gagal memperbarui nama akun.'));
    } finally {
      setSavingName(false);
    }
  }

  async function sendEmailCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailError(null);
    setSendingEmail(true);

    try {
      const response = await apiFetch<{
        email: string;
        purpose: 'email_verify' | 'email_change';
        message: string;
      }>('/auth/profile/email/send-code', {
        method: 'POST',
        body: JSON.stringify({ email: emailValue.trim(), password: emailPassword }),
      });
      setEmailTarget(response.data.email);
      setEmailPurpose(response.data.purpose);
      setEmailCode('');
      setEmailPassword('');
      toast.success(response.data.message);
    } catch (error) {
      setEmailError(errorMessage(error, 'Gagal mengirim kode verifikasi email.'));
    } finally {
      setSendingEmail(false);
    }
  }

  async function verifyEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailError(null);
    setVerifyingEmail(true);

    try {
      await apiFetch<{ user: AuthUser; message: string }>('/auth/profile/email/verify', {
        method: 'POST',
        body: JSON.stringify({ code: emailCode.trim() }),
      });
      await refresh();
      setEmailEditing(false);
      setEmailTarget(null);
      setEmailCode('');
      toast.success(
        emailPurpose === 'email_change'
          ? 'Email akun berhasil diperbarui dan diverifikasi.'
          : 'Email berhasil diverifikasi.',
      );
    } catch (error) {
      setEmailError(errorMessage(error, 'Kode verifikasi email tidak valid.'));
    } finally {
      setVerifyingEmail(false);
    }
  }

  async function savePhone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPhoneError(null);
    setPhoneMessage(null);
    setSavingPhone(true);

    try {
      const response = await apiFetch<{
        phone: string;
        sent: boolean;
        alreadyVerified: boolean;
        message: string;
      }>('/auth/profile/phone', {
        method: 'PATCH',
        body: JSON.stringify({ phone }),
      });
      setPhone(response.data.phone);
      setPhoneSent(!response.data.alreadyVerified);
      setPhoneCode('');
      await refresh();

      if (response.data.alreadyVerified) {
        setPhoneMessage(null);
        toast.success(response.data.message);
      } else {
        setPhoneMessage(response.data.message);

        if (response.data.sent) {
          toast.success(response.data.message);
        }
      }
    } catch (error) {
      setPhoneError(errorMessage(error, 'Gagal menyimpan nomor WhatsApp.'));
    } finally {
      setSavingPhone(false);
    }
  }

  async function resendPhoneCode() {
    setPhoneError(null);
    setPhoneMessage(null);
    setSendingPhone(true);

    try {
      const response = await apiFetch<{ phone: string; message: string }>(
        '/auth/profile/phone/send-code',
        { method: 'POST' },
      );
      setPhone(response.data.phone);
      setPhoneMessage(response.data.message);
      toast.success(response.data.message);
    } catch (error) {
      setPhoneError(errorMessage(error, 'Gagal mengirim kode verifikasi WhatsApp.'));
    } finally {
      setSendingPhone(false);
    }
  }

  async function verifyPhone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPhoneError(null);
    setVerifyingPhone(true);

    try {
      await apiFetch<{ user: AuthUser; message: string }>('/auth/profile/phone/verify', {
        method: 'POST',
        body: JSON.stringify({ code: phoneCode.trim() }),
      });
      await refresh();
      setPhoneSent(false);
      setPhoneCode('');
      setPhoneMessage(null);
      toast.success('Nomor WhatsApp berhasil diverifikasi.');
    } catch (error) {
      setPhoneError(errorMessage(error, 'Kode verifikasi WhatsApp tidak valid.'));
    } finally {
      setVerifyingPhone(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-xl font-semibold text-brand-700">
            {initials(user.name)}
          </span>
          <div className="min-w-0 flex-1">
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
              {user.emailVerified ? (
                <Badge variant="success">
                  <BadgeCheck className="size-3" aria-hidden="true" />
                  Email terverifikasi
                </Badge>
              ) : (
                <Badge variant="warning">Email belum diverifikasi</Badge>
              )}
              {user.phoneVerified ? (
                <Badge variant="success">
                  <BadgeCheck className="size-3" aria-hidden="true" />
                  WhatsApp terverifikasi
                </Badge>
              ) : null}
            </div>
          </div>
          <dl className="rounded-xl bg-slate-50 px-4 py-3 text-sm sm:w-40">
            <dt className="text-xs text-slate-500">Terdaftar sejak</dt>
            <dd className="mt-1 font-medium text-slate-900">
              {new Intl.DateTimeFormat('id-ID', {
                day: '2-digit',
                month: 'long',
                year: 'numeric',
              }).format(new Date(user.createdAt))}
            </dd>
          </dl>
        </div>
      </Card>

      <Card className="p-6">
        <div className="flex items-center gap-2">
          <UserRound className="size-5 text-brand-600" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-900">Nama akun</h2>
        </div>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          Nama ini tampil pada undangan, aktivitas organisasi, dan komunikasi email.
        </p>
        <form className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-start" onSubmit={saveName}>
          <div className="flex-1">
            <Input
              label="Nama lengkap"
              name="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              error={nameError ?? undefined}
              maxLength={120}
              required
            />
          </div>
          <Button type="submit" className="sm:mt-[26px]" disabled={savingName}>
            {savingName ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="size-4" aria-hidden="true" />
            )}
            Simpan nama
          </Button>
        </form>
      </Card>

      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <Mail className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Email akun</h2>
              <p className="mt-1 text-sm text-slate-500">
                Email dipakai untuk login dan menerima notifikasi.
              </p>
            </div>
          </div>
          <Badge variant={user.emailVerified ? 'success' : 'warning'}>
            {user.emailVerified ? 'Terverifikasi' : 'Belum diverifikasi'}
          </Badge>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs text-slate-500">Email saat ini</p>
          <p className="mt-1 break-all text-sm font-medium text-slate-900">{user.email}</p>
        </div>

        {emailTarget ? (
          <form className="mt-4 space-y-3" onSubmit={verifyEmail}>
            <div className="rounded-xl border border-brand-200 bg-brand-50 p-4 text-sm leading-6 text-brand-800">
              Kode 6 digit dikirim ke <strong>{emailTarget}</strong>. Masukkan kode tersebut untuk{' '}
              {emailPurpose === 'email_change' ? 'mengubah email akun' : 'memverifikasi email'}.
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
              <div className="flex-1">
                <Input
                  label="Kode verifikasi email"
                  name="emailCode"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={emailCode}
                  onChange={(event) => setEmailCode(event.target.value)}
                  error={emailError ?? undefined}
                  required
                />
              </div>
              <Button type="submit" className="sm:mt-[26px]" disabled={verifyingEmail}>
                {verifyingEmail ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                )}
                Verifikasi email
              </Button>
            </div>
            <button
              type="button"
              className="text-sm font-medium text-slate-500 hover:text-slate-700"
              onClick={() => {
                setEmailTarget(null);
                setEmailValue(user.email);
                setEmailCode('');
                setEmailError(null);
              }}
            >
              Ganti email atau kirim ulang kode
            </button>
          </form>
        ) : emailEditing || !user.emailVerified ? (
          <form className="mt-4 space-y-3" onSubmit={sendEmailCode}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label={user.emailVerified ? 'Email baru' : 'Email'}
                name="email"
                type="email"
                autoComplete="email"
                value={emailValue}
                onChange={(event) => setEmailValue(event.target.value)}
                required
              />
              <Input
                label="Password saat ini"
                name="emailPassword"
                type="password"
                autoComplete="current-password"
                value={emailPassword}
                onChange={(event) => setEmailPassword(event.target.value)}
                hint="Diperlukan untuk mengirim kode verifikasi."
                required
              />
            </div>
            {emailError ? (
              <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                {emailError}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={sendingEmail}>
                {sendingEmail ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="size-4" aria-hidden="true" />
                )}
                Kirim kode verifikasi
              </Button>
              {emailEditing && user.emailVerified ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setEmailEditing(false);
                    setEmailValue(user.email);
                    setEmailPassword('');
                    setEmailError(null);
                  }}
                >
                  Batal
                </Button>
              ) : null}
            </div>
          </form>
        ) : (
          <Button
            variant="secondary"
            className="mt-4"
            onClick={() => {
              setEmailEditing(true);
              setEmailValue(user.email);
              setEmailError(null);
            }}
          >
            <Mail className="size-4" aria-hidden="true" />
            Ubah email
          </Button>
        )}
      </Card>

      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Phone className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Nomor WhatsApp</h2>
              <p className="mt-1 text-sm text-slate-500">
                Verifikasi nomor untuk menerima notifikasi dan kode keamanan WhatsApp.
              </p>
            </div>
          </div>
          <Badge variant={user.phoneVerified ? 'success' : user.phone ? 'warning' : 'neutral'}>
            {user.phoneVerified ? 'Terverifikasi' : user.phone ? 'Belum diverifikasi' : 'Belum ada'}
          </Badge>
        </div>

        <form className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-start" onSubmit={savePhone}>
          <div className="flex-1">
            <Input
              label="Nomor WhatsApp"
              name="phone"
              type="tel"
              autoComplete="tel"
              placeholder="0812 3456 7890"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              hint="Nomor lokal akan dinormalisasi ke kode negara default."
              error={phoneError ?? undefined}
              required
            />
          </div>
          <Button
            type="submit"
            className="sm:mt-[26px]"
            disabled={savingPhone}
            variant={user.phoneVerified ? 'secondary' : 'primary'}
          >
            {savingPhone ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="size-4" aria-hidden="true" />
            )}
            {user.phoneVerified ? 'Ubah nomor' : 'Simpan & kirim kode'}
          </Button>
        </form>

        {phoneMessage ? (
          <p
            className={cn(
              'mt-3 rounded-lg border p-3 text-sm',
              phoneSent
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50 text-amber-800',
            )}
          >
            {phoneMessage}
          </p>
        ) : null}

        {phoneSent ? (
          <form className="mt-4 space-y-3" onSubmit={verifyPhone}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
              <div className="flex-1">
                <Input
                  label="Kode verifikasi WhatsApp"
                  name="phoneCode"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={phoneCode}
                  onChange={(event) => setPhoneCode(event.target.value)}
                  error={phoneError ?? undefined}
                  required
                />
              </div>
              <Button type="submit" className="sm:mt-[26px]" disabled={verifyingPhone}>
                {verifyingPhone ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                )}
                Verifikasi WhatsApp
              </Button>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void resendPhoneCode()}
              disabled={sendingPhone}
            >
              {sendingPhone ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="size-4" aria-hidden="true" />
              )}
              Kirim ulang kode
            </Button>
          </form>
        ) : !user.phoneVerified && phone.trim() ? (
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={() => void resendPhoneCode()}
            disabled={sendingPhone}
          >
            {sendingPhone ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="size-4" aria-hidden="true" />
            )}
            Kirim kode verifikasi WhatsApp
          </Button>
        ) : null}
      </Card>
    </div>
  );
}

function PasswordTab() {
  const { logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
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
      toast.success(data.message);
    },
  });

  function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError(null);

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

          <Button type="submit" disabled={changePasswordMutation.isPending}>
            {changePasswordMutation.isPending ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <KeyRound className="size-4" aria-hidden="true" />
            )}
            Perbarui password
          </Button>
        </form>
      </Card>

      <Card className="p-6">
        <h2 className="text-base font-semibold text-slate-900">Sesi perangkat ini</h2>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          Sesi memakai cookie HttpOnly. Logout akan mencabut sesi aktif pada perangkat ini.
        </p>
        <Button variant="secondary" className="mt-4" onClick={() => setLogoutDialogOpen(true)}>
          <LogOut className="size-4" aria-hidden="true" />
          Keluar dari sesi
        </Button>
      </Card>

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
