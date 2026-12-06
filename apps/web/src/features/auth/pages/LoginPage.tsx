import { ArrowRight } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { ApiError } from '../../../lib/api';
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
  const { user, login, completeTwoFactor } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');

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

  if (challengeToken) {
    return (
      <AuthShell
        eyebrow="Verifikasi 2FA"
        title="Masukkan kode keamanan"
        description="Buka aplikasi authenticator dan masukkan kode 6 digit untuk melanjutkan."
        footer={
          <button
            type="button"
            className="font-medium text-brand-600 hover:text-brand-700"
            onClick={() => {
              setChallengeToken(null);
              setTwoFactorCode('');
              setError(null);
            }}
          >
            Kembali ke login
          </button>
        }
      >
        <form className="space-y-5" onSubmit={handleTwoFactor}>
          <Input
            label="Kode 2FA"
            name="twoFactorCode"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="123456 atau kode recovery"
            value={twoFactorCode}
            onChange={(event) => setTwoFactorCode(event.target.value)}
            required
          />
          <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? 'Memverifikasi...' : 'Verifikasi'}
          </Button>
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
