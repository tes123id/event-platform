import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { Link, isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { buttonClasses } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { NotFoundPage } from './NotFoundPage';

export function RouteErrorPage() {
  const error = useRouteError();

  if (isRouteErrorResponse(error) && error.status === 404) {
    return <NotFoundPage />;
  }

  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : 'Terjadi kesalahan saat memuat halaman.';

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-16">
      <Card className="w-full max-w-lg p-8 text-center sm:p-10">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <AlertTriangle className="size-7" aria-hidden="true" />
        </span>
        <p className="mt-5 text-sm font-semibold uppercase tracking-[0.18em] text-rose-600">
          Error
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">
          Halaman gagal dimuat
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">{message}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link to="/app" className={buttonClasses({ size: 'md' })}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            Kembali ke workspace
          </Link>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className={buttonClasses({ variant: 'secondary', size: 'md' })}
          >
            Muat ulang
          </button>
        </div>
      </Card>
    </div>
  );
}
