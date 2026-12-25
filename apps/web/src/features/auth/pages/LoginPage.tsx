import { ArrowRight, Fingerprint, LoaderCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { apiFetch, ApiError } from '../../../lib/api';
import { useAuth } from '../AuthProvider';
import { clearExplicitLogout, hasExplicitLogout } from '../explicit-logout';
import { AuthShell } from './AuthShell';

interface LocationState {
  from?: string;
}

function safeRedirectPath(value: string | undefined): string {
  if (!value) {
    return '/app';
  }

  try {
    const url = new URL(value, window.location.origin);

    if (url.origin !== window.location.origin || !url.pathname.startsWith('/')) {
      return '/app';
    }

    return url.pathname;
  } catch {
    return '/app';
  }
}

export function LoginPage() {
  const { user, login, loginWithPasskey, completeTwoFactor } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPasskeySubmitting, setIsPasskeySubmitting] = useState(false);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [twoFactorMethod, setTwoFactorMethod] = useState<'totp' | 'email'>('totp');
  const [twoFactorEmailHint, setTwoFactorEmailHint] = useState('');
  const [twoFactorEmailAvailable, setTwoFactorEmailAvailable] = useState(false);
  const [twoFactorNotice, setTwoFactorNotice] = useState<string | null>(null);
  const [sendingEmailCode, setSendingEmailCode] = useState(false);

  const [explicitLogout] = useState(hasExplicitLogout);
  const rawFrom = (location.state as LocationState | null)?.from;
  const from = explicitLogout ? '/app' : safeRedirectPath(rawFrom);
  const hasExplicitFrom = !explicitLogout && Boolean(rawFrom);

  if (user) {
    return (
      <Navigate
        to={
          user.status === 'approved' || user.isSuperAdmin
            ? user.isSuperAdmin && !hasExplicitFrom
              ? '/admin'
              : from
            : '/account-status'
        }
        replace
      />
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const result = await login({ email, password });

      if (result.requiresTwoFactor && result.challengeToken) {
        setChallengeToken(result.challengeToken);
        setTwoFactorCode('');
        setTwoFactorMethod(result.method ?? 'totp');
        setTwoFactorEmailHint(result.emailHint ?? '');
        setTwoFactorEmailAvailable(Boolean(result.emailTwoFactorAvailable));
        setTwoFactorNotice(
          result.method === 'email'
            ? `Kode verifikasi dikirim ke ${result.emailHint ?? 'email akun Anda'}.`
            : null,
        );
        return;
      }

      if (!result.user) {
        throw new Error('Respons login tidak valid.');
      }

      clearExplicitLogout();

      if (result.user.status === 'approved' || result.user.isSuperAdmin) {
        navigate(result.user.isSuperAdmin && !hasExplicitFrom ? '/admin' : from, {
          replace: true,
        });
      } else {
        navigate('/account-status', { replace: true });
      }
    } catch (submitError) {
      setError(
        submitError instanceof ApiError
          ? submitError.message
          : 'Tidak dapat terhubung ke server. Coba lagi.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handlePasskeyLogin() {
    setError(null);
    setIsPasskeySubmitting(true);

    try {
      const passkeyUser = await loginWithPasskey(email.trim() || undefined);
      clearExplicitLogout();

      if (passkeyUser.status === 'approved' || passkeyUser.isSuperAdmin) {
        navigate(passkeyUser.isSuperAdmin && !hasExplicitFrom ? '/admin' : from, {
          replace: true,
        });
      } else {
        navigate('/account-status', { replace: true });
      }
    } catch (submitError) {
      if (submitError instanceof ApiError) {
        setError(submitError.message);
      } else if (submitError instanceof DOMException && submitError.name === 'NotAllowedError') {
        setError('Login passkey dibatalkan atau waktu habis. Coba lagi.');
      } else if (submitError instanceof DOMException && submitError.name === 'InvalidStateError') {
        setError('Passkey tidak tersedia di perangkat ini.');
      } else {
        setError('Login dengan passkey tidak tersedia di browser atau perangkat ini.');
      }
    } finally {
      setIsPasskeySubmitting(false);
    }
  }

  async function handleTwoFactor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challengeToken) {
      return;
    }

    setError(null);
    setIsSubmitting(true);

    try {
      const loggedInUser = await completeTwoFactor(challengeToken, twoFactorCode.trim());
      clearExplicitLogout();

      if (loggedInUser.status === 'approved' || loggedInUser.isSuperAdmin) {
        navigate(loggedInUser.isSuperAdmin && !hasExplicitFrom ? '/admin' : from, {
          replace: true,
        });
      } else {
        navigate('/account-status', { replace: true });
      }
    } catch (submitError) {
      setError(
        submitError instanceof ApiError
          ? submitError.message
          : 'Tidak dapat memverifikasi kode 2FA. Coba lagi.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSendEmailCode() {
    if (!challengeToken) {
      return;
    }

    setError(null);
    setSendingEmailCode(true);

    try {
      const response = await apiFetch<{ emailHint: string }>('/auth/2fa/email/send', {
        method: 'POST',
        body: JSON.stringify({ challengeToken }),
      });
      setTwoFactorMethod('email');
      setTwoFactorEmailHint(response.data.emailHint);
      setTwoFactorNotice(`Kode verifikasi dikirim ke ${response.data.emailHint}.`);
    } catch (submitError) {
      setError(
        submitError instanceof ApiError
          ? submitError.message
          : 'Tidak dapat mengirim kode ke email. Coba lagi.',
      );
    } finally {
      setSendingEmailCode(false);
    }
  }

  if (challengeToken) {
    return (
      <AuthShell
        eyebrow="Verifikasi 2FA"
        title="Masukkan kode keamanan"
        description={
          twoFactorMethod === 'email'
            ? `Masukkan kode 6 digit yang dikirim ke ${twoFactorEmailHint || 'email akun Anda'}.`
            : 'Buka aplikasi authenticator dan masukkan kode 6 digit untuk melanjutkan.'
        }
        footer={
          <button
            type="button"
            className="font-medium text-brand-600 hover:text-brand-700"
            onClick={() => {
              setChallengeToken(null);
              setTwoFactorCode('');
              setTwoFactorMethod('totp');
              setTwoFactorEmailHint('');
              setTwoFactorEmailAvailable(false);
              setTwoFactorNotice(null);
              setError(null);
            }}
          >
            Kembali ke login
          </button>
        }
      >
        <form className="space-y-5" onSubmit={handleTwoFactor}>
          {twoFactorNotice ? (
            <div className="rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-sm leading-6 text-sky-800">
              {twoFactorNotice}
            </div>
          ) : null}
          <Input
            label={twoFactorMethod === 'email' ? 'Kode verifikasi email' : 'Kode 2FA'}
            name="twoFactorCode"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder={twoFactorMethod === 'email' ? '123456' : '123456 atau kode recovery'}
            value={twoFactorCode}
            onChange={(event) => setTwoFactorCode(event.target.value)}
            required
          />
          <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? 'Memverifikasi...' : 'Verifikasi'}
          </Button>
          {twoFactorMethod === 'email' || twoFactorEmailAvailable ? (
            <button
              type="button"
              onClick={() => void handleSendEmailCode()}
              disabled={sendingEmailCode}
              className="w-full text-center text-sm font-medium text-brand-600 hover:text-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sendingEmailCode
                ? 'Mengirim kode...'
                : twoFactorMethod === 'email'
                  ? 'Kirim ulang kode ke email'
                  : 'Kirim kode ke email sebagai gantinya'}
            </button>
          ) : null}
          {error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm leading-6 text-rose-800">
              {error}
            </div>
          ) : null}
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="Masuk"
      title="Selamat datang kembali"
      description="Masuk untuk mengelola event, peserta, dan kehadiran organisasi Anda."
      footer={
        <p>
          Belum punya akun?{' '}
          <Link to="/register" className="font-medium text-brand-600 hover:text-brand-700">
            Daftar sebagai penyelenggara
          </Link>
        </p>
      }
    >
      <form className="space-y-5" onSubmit={handleSubmit}>
        <Input
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="nama@organisasi.id"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <Input
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          placeholder="Masukkan password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />

        <div className="flex items-center justify-between gap-3 text-sm">
          <label className="flex items-center gap-2 text-slate-600">
            <input
              type="checkbox"
              name="remember"
              className="size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            />
            Ingat saya
          </label>
          <button
            type="button"
            className="font-medium text-brand-600 hover:text-brand-700"
            onClick={() => navigate('/forgot-password')}
          >
            Lupa password?
          </button>
        </div>

        <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Memeriksa...' : 'Masuk ke dashboard'}
          {!isSubmitting ? <ArrowRight className="size-4" aria-hidden="true" /> : null}
        </Button>

        <div className="flex items-center gap-3 text-xs font-medium uppercase tracking-[0.14em] text-slate-400">
          <span className="h-px flex-1 bg-slate-200" />
          atau
          <span className="h-px flex-1 bg-slate-200" />
        </div>

        <Button
          type="button"
          variant="secondary"
          size="lg"
          className="w-full"
          disabled={isSubmitting || isPasskeySubmitting}
          onClick={() => void handlePasskeyLogin()}
        >
          {isPasskeySubmitting ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Fingerprint className="size-4" aria-hidden="true" />
          )}
          {isPasskeySubmitting ? 'Memeriksa passkey...' : 'Masuk dengan Passkey'}
        </Button>

        {error ? (
          <div
            className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm leading-6 text-rose-800"
            role="alert"
          >
            {error}
          </div>
        ) : null}
      </form>
    </AuthShell>
  );
}
