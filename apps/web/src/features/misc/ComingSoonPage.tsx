import { ArrowLeft, Construction } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '../../components/ui/Badge';
import { buttonClasses } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';

interface ComingSoonPageProps {
  title: string;
  description: string;
  phase: string;
  backTo?: string;
  backLabel?: string;
}

export function ComingSoonPage({
  title,
  description,
  phase,
  backTo = '/app',
  backLabel = 'Kembali ke dashboard',
}: ComingSoonPageProps) {
  return (
    <div className="flex min-h-[55vh] items-center justify-center">
      <Card className="w-full max-w-xl p-8 sm:p-10">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <Construction className="size-6" aria-hidden="true" />
        </span>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Badge variant="warning">{phase}</Badge>
          <Badge variant="neutral">Belum aktif</Badge>
        </div>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-950">{title}</h1>
        <p className="mt-2 text-sm leading-7 text-slate-500">{description}</p>
        <Link to={backTo} className={buttonClasses({ variant: 'secondary', className: 'mt-6' })}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          {backLabel}
        </Link>
      </Card>
    </div>
  );
}
