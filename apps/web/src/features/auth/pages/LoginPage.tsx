import { ArrowRight, Info } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { ApiError } from '../../../lib/api';
import { useAuth } from '../AuthProvider';
import { AuthShell } from './AuthShell';

interface LocationState {
  from?: string;
}

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const from = (location.state as LocationState | null)?.from ?? '/app';
  const hasExplicitFrom = Boolean((location.state as LocationState | null)?.from);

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
    setInfo(null);
    setIsSubmitting(true);

    try {
      const loggedInUser = await login({ email, password });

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
          : 'Tidak dapat terhubung ke server. Coba lagi.',
      );
    } finally {
      setIsSubmitting(false);
    }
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
            onClick={() =>
              setInfo('Reset password akan tersedia setelah integrasi email transaksional selesai.')
            }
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

        {info ? (
          <div className="flex gap-2.5 rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-sm leading-6 text-sky-800">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>{info}</p>
          </div>
        ) : null}
      </form>
    </AuthShell>
  );
}
