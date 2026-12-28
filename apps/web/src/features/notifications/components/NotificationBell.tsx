import type { AppNotification, NotificationListResult } from '@event-platform/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, LoaderCircle, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../../../components/ui/ToastProvider';
import { apiFetch, ApiError } from '../../../lib/api';
import { cn } from '../../../lib/cn';

function relativeTime(value: string): string {
  const timestamp = new Date(value).getTime();
  const diffMinutes = Math.floor((Date.now() - timestamp) / 60_000);

  if (diffMinutes < 1) {
    return 'Baru saja';
  }
  if (diffMinutes < 60) {
    return `${diffMinutes} menit lalu`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours} jam lalu`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) {
    return `${diffDays} hari lalu`;
  }

  return new Date(value).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function NotificationBell() {
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const notificationsQuery = useQuery({
    queryKey: ['notifications'],
    queryFn: async (): Promise<NotificationListResult> => {
      const response = await apiFetch<NotificationListResult>('/notifications?limit=20');
      return response.data;
    },
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

  const markReadMutation = useMutation({
    mutationFn: async (notificationId: string) => {
      await apiFetch(`/notifications/${notificationId}/read`, { method: 'POST' });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: async () => {
      await apiFetch('/notifications/read-all', { method: 'POST' });
    },
    onSuccess: () => {
      toast.success('Semua notifikasi ditandai sudah dibaca.');
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;
  const mutationError =
    markReadMutation.error instanceof ApiError
      ? markReadMutation.error.message
      : markAllMutation.error instanceof ApiError
        ? markAllMutation.error.message
        : null;

  function openNotification(notification: AppNotification) {
    if (!notification.readAt) {
      markReadMutation.mutate(notification.id);
    }
    setOpen(false);
    if (notification.url) {
      navigate(notification.url);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className="relative rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100"
        aria-label={unreadCount > 0 ? `Notifikasi, ${unreadCount} belum dibaca` : 'Notifikasi'}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Bell className="size-5" />
        {unreadCount > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-semibold leading-4 text-white ring-2 ring-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="menu"
          className="fixed inset-x-4 top-[4.5rem] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 sm:max-w-[calc(100vw-2rem)]"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">Notifikasi</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {unreadCount > 0 ? `${unreadCount} belum dibaca` : 'Semua sudah dibaca'}
              </p>
            </div>
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={() => markAllMutation.mutate()}
                disabled={markAllMutation.isPending}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700 disabled:opacity-50"
              >
                {markAllMutation.isPending ? (
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCheck className="size-3.5" aria-hidden="true" />
                )}
                Tandai semua
              </button>
            ) : null}
          </div>

          {mutationError ? (
            <p className="border-b border-rose-100 bg-rose-50 px-4 py-2 text-xs text-rose-700">
              {mutationError}
            </p>
          ) : null}

          {notificationsQuery.isPending ? (
            <div className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-slate-500">
              <LoaderCircle className="size-4 animate-spin text-brand-600" aria-hidden="true" />
              Memuat notifikasi...
            </div>
          ) : notificationsQuery.isError ? (
            <div className="px-4 py-8 text-center">
              <p className="text-sm text-rose-700">Gagal memuat notifikasi.</p>
              <button
                type="button"
                onClick={() => void notificationsQuery.refetch()}
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                Coba lagi
              </button>
            </div>
          ) : notificationsQuery.data && notificationsQuery.data.items.length > 0 ? (
            <div className="max-h-[420px] overflow-y-auto">
              {notificationsQuery.data.items.map((notification) => (
                <button
                  key={notification.id}
                  type="button"
                  role="menuitem"
                  onClick={() => openNotification(notification)}
                  className={cn(
                    'flex w-full gap-3 border-b border-slate-100 px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-slate-50',
                    !notification.readAt && 'bg-brand-50/40',
                  )}
                >
                  <span
                    className={cn(
                      'mt-1.5 size-2 shrink-0 rounded-full',
                      notification.readAt ? 'bg-slate-200' : 'bg-brand-600',
                    )}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-900">
                      {notification.title}
                    </span>
                    <span className="mt-0.5 block text-xs leading-5 text-slate-500">
                      {notification.message}
                    </span>
                    <span className="mt-1 block text-[11px] text-slate-400">
                      {relativeTime(notification.createdAt)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="px-4 py-10 text-center">
              <Bell className="mx-auto size-6 text-slate-300" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-slate-600">Tidak ada notifikasi</p>
              <p className="mt-1 text-xs text-slate-400">
                Undangan, penugasan event, dan aktivitas penting akan muncul di sini.
              </p>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
