import { useState } from 'react';
import { Download, LoaderCircle } from 'lucide-react';
import { Button, type ButtonVariant } from '../../../components/ui/Button';

interface DownloadReportButtonProps {
  url: string;
  label: string;
  variant?: ButtonVariant;
  className?: string;
}

function filenameFromDisposition(value: string | null, fallback: string): string {
  if (!value) {
    return fallback;
  }

  const match = /filename="?([^";]+)"?/i.exec(value);
  return match?.[1] ?? fallback;
}

export function DownloadReportButton({
  url,
  label,
  variant = 'secondary',
  className,
}: DownloadReportButtonProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch(url, { credentials: 'include' });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(payload?.error?.message ?? 'Gagal mengunduh laporan.');
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filenameFromDisposition(
        response.headers.get('content-disposition'),
        'laporan',
      );
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : 'Gagal mengunduh laporan.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={`inline-flex flex-col items-end gap-1 ${className ?? ''}`}>
      <Button variant={variant} onClick={() => void download()} disabled={loading}>
        {loading ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <Download className="size-4" aria-hidden="true" />
        )}
        {loading ? 'Menyiapkan...' : label}
      </Button>
      {error ? (
        <span className="text-xs text-rose-600" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
