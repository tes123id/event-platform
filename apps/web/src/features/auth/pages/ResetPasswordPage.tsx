import { CheckCircle2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { apiFetch, ApiError } from '../../../lib/api';
import { AuthShell } from './AuthShell';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (password !== confirmation) {
      setError('Konfirmasi password tidak sama.');
      return;
    }

    setSubmitting(true);

    try {
      await apiFetch<{ message: string }>('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      });
      setDone(true);
    } catch (submitError) {
      setError(
        submitError instanceof ApiError ? submitError.message : 'Tidak dapat mereset password.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      eyebrow="Reset password"
      title="Buat password baru"
      description="Masukkan password baru untuk akun Anda. Semua sesi lama akan dicabut."
      footer={
        <p>
          <Link to="/login" className="font-medium text-brand-600 hover:text-brand-700">
            Kembali ke login
          </Link>
        </p>
      }
    >
      {!token ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-800">
          Tautan reset tidak valid. Minta tautan baru dari halaman lupa password.
        </div>
      ) : done ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-800">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="size-4" aria-hidden="true" />
              Password berhasil diperbarui
            </div>
            <p className="mt-2">Silakan login menggunakan password baru Anda.</p>
          </div>
          <Link to="/login" className="block">
            <Button size="lg" className="w-full">
              Masuk sekarang
            </Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <Input
            label="Password baru"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Minimal 10 karakter"
            minLength={10}
            required
          />
          <Input
            label="Ulangi password baru"
            type="password"
            autoComplete="new-password"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            placeholder="Ulangi password"
            minLength={10}
            required
          />

          {error ? (
            <p className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
              {error}
            </p>
          ) : null}

          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting ? 'Menyimpan...' : 'Simpan password baru'}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
