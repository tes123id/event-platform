import { useMutation } from '@tanstack/react-query';
import { BadgeCheck, KeyRound, LoaderCircle, Mail, Send, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';
import { useAuth } from '../AuthProvider';

interface SetupData {
  secret: string;
  otpauthUrl: string;
  qrImageDataUrl: string;
}

interface TwoFactorSettingsProps {
  onOpenAccount?: () => void;
}

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

export function TwoFactorSettings({ onOpenAccount }: TwoFactorSettingsProps) {
  const { user } = useAuth();

  if (!user) {
    return null;
  }

  return (
    <div className="space-y-6">
      {user.isSuperAdmin ? <AuthenticatorSettings /> : null}
      <EmailTwoFactorSettings onOpenAccount={onOpenAccount} />
    </div>
  );
}

function AuthenticatorSettings() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [setup, setSetup] = useState<SetupData | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [disableMode, setDisableMode] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const setupMutation = useMutation({
    mutationFn: async (): Promise<SetupData> => {
      const response = await apiFetch<SetupData>('/auth/2fa/setup', { method: 'POST' });
      return response.data;
    },
    onSuccess: (data) => {
      setSetup(data);
      setError(null);
    },
    onError: (mutationError) => {
      setError(messageFrom(mutationError, 'Gagal memulai pengaturan 2FA.'));
    },
  });

  const enableMutation = useMutation({
    mutationFn: async (): Promise<string[]> => {
      const response = await apiFetch<{ recoveryCodes: string[] }>('/auth/2fa/enable', {
        method: 'POST',
        body: JSON.stringify({ code: code.trim() }),
      });
      return response.data.recoveryCodes;
    },
    onSuccess: async (codes) => {
      setRecoveryCodes(codes);
      setSetup(null);
      setCode('');
      setError(null);
      toast.success('2FA authenticator berhasil diaktifkan. Simpan recovery codes di tempat aman.');
      await refresh();
    },
    onError: (mutationError) => {
      setError(messageFrom(mutationError, 'Kode 2FA tidak valid.'));
    },
  });

  const disableMutation = useMutation({
    mutationFn: async () => {
      await apiFetch('/auth/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ password, code: code.trim() }),
      });
    },
    onSuccess: async () => {
      setDisableMode(false);
      setPassword('');
      setCode('');
      setRecoveryCodes(null);
      setError(null);
      toast.success('2FA authenticator dinonaktifkan.');
      await refresh();
    },
    onError: (mutationError) => {
      setError(messageFrom(mutationError, 'Gagal menonaktifkan 2FA.'));
    },
  });

  function submitEnable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    enableMutation.mutate();
  }

  function submitDisable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    disableMutation.mutate();
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <ShieldCheck className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Aplikasi authenticator</h2>
            <p className="mt-1 text-sm text-slate-500">
              Gunakan Google Authenticator, Authy, atau aplikasi TOTP lain saat login Super Admin.
            </p>
          </div>
        </div>
        <Badge variant={user?.twoFactorEnabled ? 'success' : 'neutral'}>
          {user?.twoFactorEnabled ? 'Aktif' : 'Belum aktif'}
        </Badge>
      </div>

      {error ? (
        <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </p>
      ) : null}

      {recoveryCodes ? (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-900">Simpan recovery codes ini</p>
          <p className="mt-1 text-xs leading-5 text-amber-800">
            Kode hanya ditampilkan sekali. Gunakan salah satu kode jika perangkat authenticator
            hilang.
          </p>
          <div className="mt-3 grid gap-2 font-mono text-xs text-amber-900 sm:grid-cols-2">
            {recoveryCodes.map((recoveryCode) => (
              <span key={recoveryCode}>{recoveryCode}</span>
            ))}
          </div>
        </div>
      ) : null}

      {user?.twoFactorEnabled ? (
        disableMode ? (
          <form className="mt-5 grid max-w-xl gap-3" onSubmit={submitDisable}>
            <Input
              label="Password saat ini"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <Input
              label="Kode 2FA / recovery code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoComplete="one-time-code"
              required
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="danger" disabled={disableMutation.isPending}>
                {disableMutation.isPending ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : null}
                Nonaktifkan authenticator
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setDisableMode(false);
                  setPassword('');
                  setCode('');
                  setError(null);
                }}
              >
                Batal
              </Button>
            </div>
          </form>
        ) : (
          <Button
            variant="secondary"
            className="mt-5"
            onClick={() => {
              setDisableMode(true);
              setError(null);
            }}
          >
            <KeyRound className="size-4" aria-hidden="true" />
            Nonaktifkan authenticator
          </Button>
        )
      ) : setup ? (
        <div className="mt-5 grid gap-6 lg:grid-cols-[260px_1fr]">
          <div>
            <img
              src={setup.qrImageDataUrl}
              alt="QR code authenticator"
              className="size-60 rounded-xl border border-slate-200 bg-white p-2"
            />
          </div>
          <form className="space-y-3" onSubmit={submitEnable}>
            <p className="text-sm leading-6 text-slate-600">
              Scan QR dengan Google Authenticator, Authy, atau aplikasi TOTP lain. Jika tidak bisa
              scan, masukkan secret berikut:
            </p>
            <p className="break-all rounded-lg bg-slate-50 p-3 font-mono text-xs text-slate-700">
              {setup.secret}
            </p>
            <Input
              label="Kode 6 digit"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={enableMutation.isPending}>
                {enableMutation.isPending ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="size-4" aria-hidden="true" />
                )}
                Aktifkan authenticator
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setSetup(null);
                  setCode('');
                  setError(null);
                }}
              >
                Batal
              </Button>
            </div>
          </form>
        </div>
      ) : (
        <Button
          className="mt-5"
          onClick={() => {
            setError(null);
            setupMutation.mutate();
          }}
          disabled={setupMutation.isPending}
        >
          {setupMutation.isPending ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <KeyRound className="size-4" aria-hidden="true" />
          )}
          Aktifkan authenticator
        </Button>
      )}
    </div>
  );
}

function EmailTwoFactorSettings({ onOpenAccount }: TwoFactorSettingsProps) {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [setupSent, setSetupSent] = useState(false);
  const [emailHint, setEmailHint] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [disableMode, setDisableMode] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setupMutation = useMutation({
    mutationFn: async (): Promise<{ emailHint: string }> => {
      const response = await apiFetch<{ sent: boolean; emailHint: string }>(
        '/auth/2fa/email/setup',
        {
          method: 'POST',
        },
      );
      return response.data;
    },
    onSuccess: (data) => {
      setSetupSent(true);
      setEmailHint(data.emailHint);
      setCode('');
      setError(null);
      toast.success(`Kode verifikasi dikirim ke ${data.emailHint}.`);
    },
    onError: (mutationError) => {
      setError(messageFrom(mutationError, 'Gagal mengirim kode verifikasi email.'));
    },
  });

  const enableMutation = useMutation({
    mutationFn: async () => {
      const response = await apiFetch<{ user: unknown }>('/auth/2fa/email/enable', {
        method: 'POST',
        body: JSON.stringify({ code: code.trim() }),
      });
      return response.data;
    },
    onSuccess: async () => {
      setSetupSent(false);
      setCode('');
      setError(null);
      toast.success('Verifikasi email 2FA berhasil diaktifkan.');
      await refresh();
    },
    onError: (mutationError) => {
      setError(messageFrom(mutationError, 'Kode verifikasi email tidak valid.'));
    },
  });

  const disableMutation = useMutation({
    mutationFn: async () => {
      const response = await apiFetch<{ user: unknown }>('/auth/2fa/email/disable', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      return response.data;
    },
    onSuccess: async () => {
      setDisableMode(false);
      setPassword('');
      setError(null);
      toast.success('Verifikasi email 2FA dinonaktifkan.');
      await refresh();
    },
    onError: (mutationError) => {
      setError(messageFrom(mutationError, 'Gagal menonaktifkan verifikasi email 2FA.'));
    },
  });

  function submitEnable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    enableMutation.mutate();
  }

  function submitDisable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    disableMutation.mutate();
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <Mail className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Kode email</h2>
            <p className="mt-1 text-sm text-slate-500">
              Terima kode 6 digit di email setiap kali login sebagai lapisan keamanan tambahan.
            </p>
          </div>
        </div>
        <Badge variant={user?.twoFactorEmailEnabled ? 'success' : 'neutral'}>
          {user?.twoFactorEmailEnabled ? 'Aktif' : 'Belum aktif'}
        </Badge>
      </div>

      {user?.emailVerified ? (
        <p className="mt-3 flex w-fit items-center gap-1.5 text-xs font-medium text-emerald-700">
          <BadgeCheck className="size-3.5" aria-hidden="true" />
          Email terverifikasi
        </p>
      ) : (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-900">Verifikasi email terlebih dahulu</p>
          <p className="mt-1 text-xs leading-5 text-amber-800">
            Kode email 2FA hanya dapat diaktifkan setelah alamat email akun diverifikasi.
          </p>
          {onOpenAccount ? (
            <Button size="sm" variant="secondary" className="mt-3" onClick={onOpenAccount}>
              Buka Profil Akun
            </Button>
          ) : null}
        </div>
      )}

      {error ? (
        <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </p>
      ) : null}

      {user?.twoFactorEmailEnabled ? (
        disableMode ? (
          <form className="mt-5 grid max-w-xl gap-3" onSubmit={submitDisable}>
            <Input
              label="Password saat ini"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="danger" disabled={disableMutation.isPending}>
                {disableMutation.isPending ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : null}
                Nonaktifkan kode email
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setDisableMode(false);
                  setPassword('');
                  setError(null);
                }}
              >
                Batal
              </Button>
            </div>
          </form>
        ) : (
          <Button
            variant="secondary"
            className="mt-5"
            onClick={() => {
              setDisableMode(true);
              setError(null);
            }}
          >
            <KeyRound className="size-4" aria-hidden="true" />
            Nonaktifkan kode email
          </Button>
        )
      ) : setupSent ? (
        <form className="mt-5 max-w-xl space-y-3" onSubmit={submitEnable}>
          <div className="rounded-xl border border-brand-200 bg-brand-50 p-4 text-sm leading-6 text-brand-800">
            Kode 6 digit dikirim ke <strong>{emailHint || user?.email}</strong>. Masukkan kode untuk
            mengaktifkan verifikasi email 2FA.
          </div>
          <Input
            label="Kode verifikasi email"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            required
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={enableMutation.isPending}>
              {enableMutation.isPending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="size-4" aria-hidden="true" />
              )}
              Aktifkan kode email
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setupMutation.mutate()}
              disabled={setupMutation.isPending}
            >
              {setupMutation.isPending ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="size-4" aria-hidden="true" />
              )}
              Kirim ulang
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setSetupSent(false);
                setCode('');
                setError(null);
              }}
            >
              Batal
            </Button>
          </div>
        </form>
      ) : (
        <Button
          className="mt-5"
          onClick={() => {
            setError(null);
            setupMutation.mutate();
          }}
          disabled={setupMutation.isPending || !user?.emailVerified}
        >
          {setupMutation.isPending ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="size-4" aria-hidden="true" />
          )}
          Aktifkan kode email
        </Button>
      )}
    </div>
  );
}
