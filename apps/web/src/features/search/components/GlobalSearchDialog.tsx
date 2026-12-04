import type { AuthUser, GlobalSearchResult } from '@event-platform/shared';
import { useQuery } from '@tanstack/react-query';
import { Building2, CalendarDays, LoaderCircle, Search, UserRound, Users } from 'lucide-react';
import { useDeferredValue, useEffect, useRef, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { apiFetch } from '../../../lib/api';
import { formatEventDateTime } from '../../events/event-utils';

interface GlobalSearchDialogProps {
  open: boolean;
  variant: 'user' | 'admin';
  query: string;
  onQuery: (value: string) => void;
  onClose: () => void;
}

export function GlobalSearchDialog({
  open,
  variant,
  query,
  onQuery,
  onClose,
}: GlobalSearchDialogProps) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const deferredQuery = useDeferredValue(query.trim());
  const active = open && deferredQuery.length >= 2;

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose, open]);

  const searchQuery = useQuery({
    queryKey: ['global-search', variant, deferredQuery],
    queryFn: async () => {
      if (variant === 'admin') {
        const response = await apiFetch<{ items: AuthUser[] }>(
          `/admin/users?search=${encodeURIComponent(deferredQuery)}&limit=5`,
        );
        return { kind: 'admin' as const, users: response.data.items };
      }

      const response = await apiFetch<GlobalSearchResult>(
        `/search?q=${encodeURIComponent(deferredQuery)}`,
      );
      return { kind: 'user' as const, result: response.data };
    },
    enabled: active,
    staleTime: 15_000,
  });

  if (!open) {
    return null;
  }

  const loading = active && searchQuery.isFetching;
  const data = active ? searchQuery.data : undefined;

  function openResult(path: string) {
    onClose();
    navigate(path);
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-slate-950/45 p-4 pt-[10vh] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Pencarian global"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4">
          <Search className="size-5 text-slate-400" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && query.trim().length >= 2) {
                if (variant === 'admin') {
                  onClose();
                  navigate(`/admin/users?search=${encodeURIComponent(query.trim())}`);
                }
              }
            }}
            placeholder={
              variant === 'admin'
                ? 'Cari pengguna, nama, atau email...'
                : 'Cari event, peserta, atau organisasi...'
            }
            className="h-14 w-full bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
          />
          {loading ? (
            <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
          ) : null}
          <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-400">
            Esc
          </kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {query.trim().length < 2 ? (
            <p className="px-3 py-8 text-center text-sm text-slate-400">
              Ketik minimal 2 karakter untuk mencari.
            </p>
          ) : loading && !data ? (
            <p className="px-3 py-8 text-center text-sm text-slate-400">Mencari...</p>
          ) : variant === 'admin' && data?.kind === 'admin' ? (
            data.users.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-slate-400">
                Pengguna tidak ditemukan.
              </p>
            ) : (
              <div className="space-y-1">
                {data.users.map((user) => (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() =>
                      openResult(`/admin/users?search=${encodeURIComponent(user.email)}`)
                    }
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-slate-50"
                  >
                    <span className="flex size-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                      <UserRound className="size-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-900">
                        {user.name}
                      </span>
                      <span className="block truncate text-xs text-slate-500">{user.email}</span>
                    </span>
                    <Badge variant="neutral">{user.status}</Badge>
                  </button>
                ))}
                <Link
                  to={`/admin/users?search=${encodeURIComponent(query.trim())}`}
                  onClick={onClose}
                  className="block px-3 py-2 text-center text-xs font-medium text-brand-600 hover:text-brand-700"
                >
                  Lihat semua hasil pengguna
                </Link>
              </div>
            )
          ) : variant === 'user' && data?.kind === 'user' ? (
            <UserSearchResults result={data.result} query={query} onNavigate={openResult} />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function UserSearchResults({
  result,
  query,
  onNavigate,
}: {
  result: GlobalSearchResult;
  query: string;
  onNavigate: (path: string) => void;
}) {
  const empty =
    result.organizations.length === 0 &&
    result.events.length === 0 &&
    result.participants.length === 0;

  if (empty) {
    return (
      <p className="px-3 py-8 text-center text-sm text-slate-400">
        Tidak ada hasil untuk “{query.trim()}”.
      </p>
    );
  }

  return (
    <div className="space-y-4 p-1">
      {result.events.length > 0 ? (
        <SearchGroup title="Event" icon={CalendarDays}>
          {result.events.map((event) => (
            <SearchResultButton
              key={event.id}
              onClick={() => onNavigate(`/app/events/${event.id}`)}
              title={event.name}
              description={`${event.organizationName} · ${formatEventDateTime(event.startsAt, event.timezone)}`}
              icon={CalendarDays}
            />
          ))}
        </SearchGroup>
      ) : null}

      {result.participants.length > 0 ? (
        <SearchGroup title="Peserta" icon={Users}>
          {result.participants.map((participant) => (
            <SearchResultButton
              key={`${participant.registrationId}-${participant.eventId}`}
              onClick={() =>
                onNavigate(
                  `/app/events/${participant.eventId}?tab=participants&search=${encodeURIComponent(participant.registrationNumber)}`,
                )
              }
              title={participant.participantName}
              description={`${participant.registrationNumber} · ${participant.eventName}`}
              icon={Users}
            />
          ))}
        </SearchGroup>
      ) : null}

      {result.organizations.length > 0 ? (
        <SearchGroup title="Organisasi" icon={Building2}>
          {result.organizations.map((organization) => (
            <SearchResultButton
              key={organization.id}
              onClick={() => onNavigate(`/app/organizations/${organization.id}`)}
              title={organization.name}
              description={organization.slug}
              icon={Building2}
            />
          ))}
        </SearchGroup>
      ) : null}
    </div>
  );
}

function SearchGroup({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: typeof Building2;
  children: ReactNode;
}) {
  return (
    <section>
      <h3 className="flex items-center gap-1.5 px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        <Icon className="size-3.5" aria-hidden="true" />
        {title}
      </h3>
      <div className="space-y-0.5">{children}</div>
    </section>
  );
}

function SearchResultButton({
  title,
  description,
  icon: Icon,
  onClick,
}: {
  title: string;
  description: string;
  icon: typeof Building2;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-slate-50"
    >
      <span className="flex size-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-slate-900">{title}</span>
        <span className="block truncate text-xs text-slate-500">{description}</span>
      </span>
    </button>
  );
}
