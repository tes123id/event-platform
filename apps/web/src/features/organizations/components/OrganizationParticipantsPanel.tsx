import type { OrganizationParticipant } from '@event-platform/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle, Merge, RefreshCw, Search, Users } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Input } from '../../../components/ui/Input';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { apiFetch, ApiError } from '../../../lib/api';

interface OrganizationParticipantsPanelProps {
  organizationId: string;
}

export function OrganizationParticipantsPanel({
  organizationId,
}: OrganizationParticipantsPanelProps) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [mergeFormOpen, setMergeFormOpen] = useState(false);
  const [confirmMergeOpen, setConfirmMergeOpen] = useState(false);
  const [sourceId, setSourceId] = useState('');
  const [targetId, setTargetId] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const participantsQuery = useQuery({
    queryKey: ['organization', organizationId, 'participants', { search, page }],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        limit: '50',
      });
      if (search) {
        params.set('search', search);
      }

      const response = await apiFetch<{ items: OrganizationParticipant[] }>(
        `/organizations/${organizationId}/participants?${params.toString()}`,
      );

      return {
        items: response.data.items,
        meta: response.meta ?? {
          page,
          limit: 50,
          total: response.data.items.length,
          totalPages: 1,
        },
      };
    },
  });

  const mergeMutation = useMutation({
    mutationFn: async () => {
      const response = await apiFetch<{ movedRegistrations: number }>(
        `/organizations/${organizationId}/participants/merge`,
        {
          method: 'POST',
          body: JSON.stringify({
            sourceParticipantId: sourceId,
            targetParticipantId: targetId,
          }),
        },
      );
      return response.data;
    },
    onSuccess: (result) => {
      setConfirmMergeOpen(false);
      setMergeFormOpen(false);
      setSourceId('');
      setTargetId('');
      setNotice(
        `Peserta berhasil digabungkan. ${result.movedRegistrations} registrasi dipindahkan.`,
      );
      void queryClient.invalidateQueries({
        queryKey: ['organization', organizationId, 'participants'],
      });
    },
  });

  const participants = participantsQuery.data?.items ?? [];
  const meta = participantsQuery.data?.meta;
  const options = participants.map((participant) => ({
    value: participant.id,
    label: participant.name,
    description: `${participant.email || participant.phone || 'Tanpa kontak'} · ${participant.registrationCount} registrasi`,
  }));

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(searchInput.trim());
    setPage(1);
  }

  return (
    <div className="space-y-5">
      {notice ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      ) : null}

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Direktori peserta</h2>
            <p className="mt-1 text-sm text-slate-500">
              Gabungkan peserta duplikat. Registrasi peserta sumber akan dipindahkan ke peserta
              tujuan, lalu peserta sumber dihapus.
            </p>
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              setNotice(null);
              mergeMutation.reset();
              setMergeFormOpen((open) => !open);
            }}
          >
            <Merge className="size-4" aria-hidden="true" />
            Gabungkan peserta
          </Button>
        </div>

        {mergeFormOpen ? (
          <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
            <p className="text-sm font-medium text-amber-900">Gabungkan peserta duplikat</p>
            <p className="mt-1 text-xs leading-5 text-amber-800">
              Kedua peserta tidak boleh memiliki registrasi pada event yang sama. Data kontak yang
              kosong pada peserta tujuan akan diisi dari peserta sumber.
            </p>
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              <div className="space-y-1.5">
                <span className="block text-sm font-medium text-slate-700">Peserta sumber</span>
                <SearchableSelect
                  value={sourceId}
                  onChange={setSourceId}
                  options={options.filter((option) => option.value !== targetId)}
                  placeholder="Pilih peserta sumber"
                  searchPlaceholder="Cari nama atau email..."
                  ariaLabel="Peserta sumber"
                />
              </div>
              <div className="space-y-1.5">
                <span className="block text-sm font-medium text-slate-700">Peserta tujuan</span>
                <SearchableSelect
                  value={targetId}
                  onChange={setTargetId}
                  options={options.filter((option) => option.value !== sourceId)}
                  placeholder="Pilih peserta tujuan"
                  searchPlaceholder="Cari nama atau email..."
                  ariaLabel="Peserta tujuan"
                />
              </div>
            </div>
            <div className="mt-4 flex justify-end">
              <Button
                disabled={!sourceId || !targetId || sourceId === targetId}
                onClick={() => {
                  mergeMutation.reset();
                  setConfirmMergeOpen(true);
                }}
              >
                Lanjutkan
              </Button>
            </div>
          </div>
        ) : null}

        <form onSubmit={submitSearch} className="mt-5 flex w-full max-w-md gap-2">
          <Input
            label="Cari peserta"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Nama, email, telepon, atau institusi..."
            className="flex-1"
          />
          <Button type="submit" variant="secondary" className="mt-6">
            <Search className="size-4" aria-hidden="true" />
            Cari
          </Button>
        </form>
      </Card>

      <Card className="overflow-hidden">
        {participantsQuery.isPending ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
            <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
            Memuat peserta...
          </div>
        ) : participantsQuery.isError ? (
          <div className="p-6">
            <p className="text-sm text-rose-700">Gagal memuat peserta organisasi.</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => void participantsQuery.refetch()}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              Coba lagi
            </Button>
          </div>
        ) : participants.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Belum ada peserta"
            description="Peserta akan muncul setelah registrasi manual, import, atau registrasi publik."
            className="m-4 border-0 bg-transparent"
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-[0.12em] text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Peserta</th>
                    <th className="px-4 py-3 font-medium">Kontak</th>
                    <th className="px-4 py-3 font-medium">Institusi</th>
                    <th className="px-4 py-3 font-medium">Registrasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {participants.map((participant) => (
                    <tr key={participant.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-medium text-slate-900">{participant.name}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {participant.email || participant.phone || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {participant.institution || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="neutral">{participant.registrationCount} registrasi</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {meta && meta.total > 0 ? (
              <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
                <p>
                  Menampilkan {(meta.page - 1) * meta.limit + 1}–
                  {Math.min(meta.page * meta.limit, meta.total)} dari {meta.total} peserta
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page <= 1 || participantsQuery.isFetching}
                    onClick={() => setPage(Math.max(1, page - 1))}
                  >
                    Sebelumnya
                  </Button>
                  <span className="text-xs">
                    {meta.page} / {Math.max(1, meta.totalPages)}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={page >= meta.totalPages || participantsQuery.isFetching}
                    onClick={() => setPage(page + 1)}
                  >
                    Berikutnya
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </Card>

      <ConfirmDialog
        open={confirmMergeOpen}
        title="Gabungkan peserta?"
        description="Registrasi peserta sumber akan dipindahkan ke peserta tujuan, lalu peserta sumber dihapus permanen. Tindakan ini tercatat di audit log."
        confirmLabel="Gabungkan"
        variant="danger"
        busy={mergeMutation.isPending}
        error={mergeMutation.error instanceof ApiError ? mergeMutation.error.message : null}
        onClose={() => setConfirmMergeOpen(false)}
        onConfirm={() => mergeMutation.mutate()}
      />
    </div>
  );
}
