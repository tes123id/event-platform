import { ArrowRight } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { ApiError } from '../../../lib/api';
import { useAuth } from '../AuthProvider';
import { AuthShell } from './AuthShell';

export function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/account-status" replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (password !== passwordConfirmation) {
      setError('Konfirmasi password tidak sama.');
      return;
    }

    if (!termsAccepted) {
      setError('Anda harus menyetujui ketentuan dan kebijakan privasi.');
      return;
    }

    setIsSubmitting(true);

    try {
      await register({
        name,
        email,
        password,
        termsAccepted: true,
      });
      navigate('/account-status', { replace: true });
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
      eyebrow="Registrasi Penyelenggara"
      title="Mulai kelola event Anda"
      description="Buat akun penyelenggara. Akun baru akan melalui moderasi admin sebelum dapat membuat organisasi dan event."
      footer={
        <p>
          Sudah punya akun?{' '}
          <Link to="/login" className="font-medium text-brand-600 hover:text-brand-700">
            Masuk
          </Link>
        </p>
      }
    >
      <form className="space-y-4" onSubmit={handleSubmit}>
        <Input
          label="Nama lengkap"
          name="name"
          autoComplete="name"
          placeholder="Nama Anda"
          value={name}
          onChange={(event) => setName(event.target.value)}
          minLength={2}
          required
        />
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
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Password"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="Minimal 10 karakter"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength={10}
            required
          />
          <Input
            label="Konfirmasi password"
            name="passwordConfirmation"
            type="password"
            autoComplete="new-password"
            placeholder="Ulangi password"
            value={passwordConfirmation}
            onChange={(event) => setPasswordConfirmation(event.target.value)}
            minLength={10}
            required
          />
        </div>

        <label className="flex items-start gap-2.5 text-sm leading-6 text-slate-600">
          <input
            type="checkbox"
            name="terms"
            className="mt-1 size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            checked={termsAccepted}
            onChange={(event) => setTermsAccepted(event.target.checked)}
          />
          <span>
            Saya menyetujui{' '}
            <Link to="/terms" className="font-medium text-brand-600 hover:text-brand-700">
              Ketentuan Penggunaan
            </Link>{' '}
            dan{' '}
            <Link to="/privacy" className="font-medium text-brand-600 hover:text-brand-700">
              Kebijakan Privasi
            </Link>
            .
          </span>
        </label>

        <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Membuat akun...' : 'Daftar sebagai penyelenggara'}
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

        <p className="text-xs leading-5 text-slate-500">
          Setelah mendaftar, akun berstatus <strong>pending</strong> sampai disetujui admin
          platform.
        </p>
      </form>
    </AuthShell>
  );
}
