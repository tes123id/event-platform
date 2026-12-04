import { ArrowRight, MailCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { apiFetch, ApiError } from '../../../lib/api';
import { AuthShell } from './AuthShell';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      await apiFetch<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      setSent(true);
    } catch (submitError) {
      setError(
        submitError instanceof ApiError
          ? submitError.message
          : 'Tidak dapat memproses permintaan reset password.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      eyebrow="Reset password"
      title="Lupa password?"
      description="Masukkan email akun. Kami akan mengirim tautan untuk membuat password baru."
      footer={
        <p>
          Ingat password?{' '}
          <Link to="/login" className="font-medium text-brand-600 hover:text-brand-700">
            Kembali ke login
          </Link>
        </p>
      }
    >
      {sent ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-800">
            <div className="flex items-center gap-2 font-semibold">
              <MailCheck className="size-4" aria-hidden="true" />
              Periksa email Anda
            </div>
            <p className="mt-2">
              Jika {email} terdaftar, tautan reset password sudah dikirim. Tautan berlaku selama 60
              menit.
            </p>
          </div>
          <Link to="/login" className="block">
            <Button variant="secondary" size="lg" className="w-full">
              Kembali ke login
            </Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="nama@email.com"
            required
          />

          {error ? (
            <p className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
              {error}
            </p>
          ) : null}

          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting ? 'Mengirim...' : 'Kirim tautan reset'}
            {!submitting ? <ArrowRight className="size-4" aria-hidden="true" /> : null}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
