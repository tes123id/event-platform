import { useMutation } from '@tanstack/react-query';
import { KeyRound, LoaderCircle, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { apiFetch, ApiError } from '../../../lib/api';
import { useAuth } from '../AuthProvider';

interface SetupData {
  secret: string;
  otpauthUrl: string;
  qrImageDataUrl: string;
}

export function TwoFactorSettings() {
  const { user, refresh } = useAuth();
  const [setup, setSetup] = useState<SetupData | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [disableMode, setDisableMode] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const setupMutation = useMutation({
    mutationFn: async (): Promise<SetupData> => {
      const response = await apiFetch<SetupData>('/auth/2fa/setup', { method: 'POST' });
      return response.data;
    },
    onSuccess: (data) => {
      setSetup(data);
      setError(null);
      setNotice(null);
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal memulai pengaturan 2FA.',
      );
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
      setNotice('2FA berhasil diaktifkan. Simpan recovery codes di tempat aman.');
      await refresh();
    },
    onError: (mutationError) => {
      setError(mutationError instanceof ApiError ? mutationError.message : 'Kode 2FA tidak valid.');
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
      setNotice('2FA dinonaktifkan.');
      await refresh();
    },
    onError: (mutationError) => {
      setError(
        mutationError instanceof ApiError ? mutationError.message : 'Gagal menonaktifkan 2FA.',
      );
    },
  });

  if (!user?.isSuperAdmin) {
    return null;
  }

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
    <div id="two-factor" className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <ShieldCheck className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Autentikasi dua faktor</h2>
            <p className="mt-1 text-sm text-slate-500">
              Lindungi akun Super Admin dengan kode authenticator saat login.
            </p>
          </div>
        </div>
        <Badge variant={user.twoFactorEnabled ? 'success' : 'neutral'}>
          {user.twoFactorEnabled ? 'Aktif' : 'Belum aktif'}
        </Badge>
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

      {user.twoFactorEnabled ? (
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
                Nonaktifkan 2FA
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
              setNotice(null);
            }}
          >
            <KeyRound className="size-4" aria-hidden="true" />
            Nonaktifkan 2FA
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
                Aktifkan 2FA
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
            setNotice(null);
            setupMutation.mutate();
          }}
          disabled={setupMutation.isPending}
        >
          {setupMutation.isPending ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <KeyRound className="size-4" aria-hidden="true" />
          )}
          Aktifkan 2FA
        </Button>
      )}
    </div>
  );
}
