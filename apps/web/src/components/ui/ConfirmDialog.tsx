import { AlertTriangle, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './Button';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  busy?: boolean;
  error?: string | null;
  reason?: {
    label: string;
    placeholder?: string;
    minLength?: number;
    required?: boolean;
  };
  onClose: () => void;
  onConfirm: (reason?: string) => void;
}

export function ConfirmDialog(props: ConfirmDialogProps) {
  if (!props.open) {
    return null;
  }

  return <ConfirmDialogContent {...props} />;
}

function ConfirmDialogContent({
  title,
  description,
  confirmLabel = 'Konfirmasi',
  cancelLabel = 'Batal',
  variant = 'primary',
  busy = false,
  error,
  reason,
  onClose,
  onConfirm,
}: ConfirmDialogProps) {
  const [value, setValue] = useState('');
  const minLength = reason?.minLength ?? 0;
  const reasonInvalid = Boolean(reason?.required) && value.trim().length < minLength;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) {
        onClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [busy, onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 gap-3">
            <span
              className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${
                variant === 'danger' ? 'bg-rose-50 text-rose-600' : 'bg-brand-50 text-brand-600'
              }`}
            >
              <AlertTriangle className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="confirm-dialog-title" className="text-lg font-semibold text-slate-900">
                {title}
              </h2>
              {description ? (
                <div className="mt-1 text-sm leading-6 text-slate-500">{description}</div>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
            aria-label="Tutup"
          >
            <X className="size-4" />
          </button>
        </div>

        {reason ? (
          <label className="mt-4 block">
            <span className="text-sm font-medium text-slate-700">{reason.label}</span>
            <textarea
              autoFocus
              value={value}
              onChange={(event) => setValue(event.target.value)}
              rows={4}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
              placeholder={reason.placeholder}
            />
            {reason.required && minLength > 0 ? (
              <span className="mt-1 block text-xs text-slate-500">
                Minimal {minLength} karakter.
              </span>
            ) : null}
          </label>
        ) : null}

        {error ? (
          <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            variant={variant}
            onClick={() => onConfirm(reason ? value.trim() : undefined)}
            disabled={busy || reasonInvalid}
          >
            {busy ? 'Memproses...' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
