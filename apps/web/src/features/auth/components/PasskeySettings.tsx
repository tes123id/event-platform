import type { PasskeySummary } from '@event-platform/shared';
import { startRegistration } from '@simplewebauthn/browser';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fingerprint, KeyRound, LoaderCircle, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Input } from '../../../components/ui/Input';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';

function messageFrom(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof DOMException && error.name === 'NotAllowedError') {
    return 'Pendaftaran passkey dibatalkan atau waktu habis.';
  }
  if (error instanceof DOMException && error.name === 'InvalidStateError') {
    return 'Passkey sudah terdaftar di perangkat ini.';
  }
  if (error instanceof DOMException && error.name === 'SecurityError') {
    return 'Domain aplikasi belum mendukung passkey. Periksa konfigurasi WebAuthn.';
  }
  return fallback;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value));
}

export function PasskeySettings() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PasskeySummary | null>(null);

  const supported = typeof window !== 'undefined' && 'PublicKeyCredential' in window;

  const passkeysQuery = useQuery({
    queryKey: ['auth', 'passkeys'],
    queryFn: async () => {
      const response = await apiFetch<{ items: PasskeySummary[] }>('/auth/passkeys');
      return response.data.items;
    },
  });

  const registerMutation = useMutation({
    mutationFn: async () => {
      const optionsResponse = await apiFetch<{
        challengeId: string;
        options: Parameters<typeof startRegistration>[0]['optionsJSON'];
      }>('/auth/passkeys/register/options', { method: 'POST' });

      const credential = await startRegistration({
        optionsJSON: optionsResponse.data.options,
      });

      const verifyResponse = await apiFetch<{ passkey: PasskeySummary }>(
        '/auth/passkeys/register/verify',
        {
          method: 'POST',
          body: JSON.stringify({
            challengeId: optionsResponse.data.challengeId,
            name: name.trim() || undefined,
            response: credential,
          }),
        },
      );

      return verifyResponse.data.passkey;
    },
    onSuccess: (passkey) => {
      setName('');
      setError(null);
      toast.success(`Passkey "${passkey.name}" berhasil ditambahkan.`);
      void queryClient.invalidateQueries({ queryKey: ['auth', 'passkeys'] });
    },
    onError: (mutationError) => {
      setError(messageFrom(mutationError, 'Gagal menambahkan passkey.'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (passkeyId: string) => {
      await apiFetch(`/auth/passkeys/${passkeyId}`, { method: 'DELETE' });
    },
    onSuccess: () => {
      setDeleteTarget(null);
      toast.success('Passkey berhasil dihapus.');
      void queryClient.invalidateQueries({ queryKey: ['auth', 'passkeys'] });
    },
    onError: (mutationError) => {
      setError(messageFrom(mutationError, 'Gagal menghapus passkey.'));
    },
  });

  function submitRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    registerMutation.mutate();
  }

  const passkeys = passkeysQuery.data ?? [];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Fingerprint className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Passkey</h2>
              <p className="mt-1 text-sm leading-6 text-slate-500">
                Login tanpa mengetik password menggunakan sidik jari, Face ID, atau PIN perangkat.
                Passkey tersimpan aman di perangkat dan tidak dapat dipakai dari perangkat lain.
              </p>
            </div>
          </div>
          <Badge variant={passkeys.length > 0 ? 'success' : 'neutral'}>
            {passkeys.length > 0 ? `${passkeys.length} terdaftar` : 'Belum ada'}
          </Badge>
        </div>

        <form
          className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-start"
          onSubmit={submitRegister}
        >
          <div className="flex-1">
            <Input
              label="Nama perangkat (opsional)"
              name="passkeyName"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Contoh: Laptop Kantor"
              hint="Nama membantu Anda mengenali passkey di daftar."
              maxLength={80}
            />
          </div>
          <Button
            type="submit"
            className="sm:mt-[26px]"
            disabled={!supported || registerMutation.isPending}
          >
            {registerMutation.isPending ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="size-4" aria-hidden="true" />
            )}
            {registerMutation.isPending ? 'Membuat passkey...' : 'Tambah Passkey'}
          </Button>
        </form>

        {!supported ? (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Browser ini belum mendukung passkey/WebAuthn. Gunakan browser modern melalui HTTPS (atau
            localhost saat development).
          </p>
        ) : null}

        {error ? (
          <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        ) : null}

        <div className="mt-6">
          {passkeysQuery.isPending ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Memuat passkey...
            </div>
          ) : passkeysQuery.isError ? (
            <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              Gagal memuat daftar passkey.
            </p>
          ) : passkeys.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
              Belum ada passkey terdaftar. Tambahkan satu untuk mulai login dengan passkey.
            </p>
          ) : (
            <ul className="space-y-2">
              {passkeys.map((passkey) => (
                <li
                  key={passkey.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                      <KeyRound className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">{passkey.name}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Dibuat {formatDate(passkey.createdAt)}
                        {passkey.lastUsedAt
                          ? ` · Terakhir dipakai ${formatDate(passkey.lastUsedAt)}`
                          : ' · Belum pernah dipakai'}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {passkey.backedUp ? (
                          <Badge variant="success">Tersinkron</Badge>
                        ) : (
                          <Badge variant="neutral">Perangkat ini</Badge>
                        )}
                        {passkey.deviceType ? (
                          <Badge variant="neutral">{passkey.deviceType}</Badge>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setDeleteTarget(passkey)}
                    disabled={deleteMutation.isPending}
                    aria-label={`Hapus passkey ${passkey.name}`}
                  >
                    <Trash2 className="size-4 text-rose-600" aria-hidden="true" />
                    Hapus
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus passkey?"
        description={
          deleteTarget
            ? `Passkey "${deleteTarget.name}" tidak dapat dipakai lagi untuk login setelah dihapus.`
            : undefined
        }
        confirmLabel="Hapus passkey"
        variant="danger"
        busy={deleteMutation.isPending}
        error={
          deleteMutation.isError
            ? messageFrom(deleteMutation.error, 'Gagal menghapus passkey.')
            : null
        }
        onClose={() => {
          if (!deleteMutation.isPending) setDeleteTarget(null);
        }}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
