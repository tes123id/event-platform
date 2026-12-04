import { CalendarCheck2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/cn';

interface LogoProps {
  className?: string;
  compact?: boolean;
  to?: string;
  tone?: 'dark' | 'light';
}

export function Logo({ className, compact = false, to = '/', tone = 'dark' }: LogoProps) {
  return (
    <Link to={to} className={cn('inline-flex items-center gap-2.5', className)}>
      <span className="flex size-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm shadow-brand-600/25">
        <CalendarCheck2 className="size-5" aria-hidden="true" />
      </span>
      {!compact ? (
        <span
          className={cn(
            'text-[1.05rem] font-semibold tracking-tight',
            tone === 'light' ? 'text-white' : 'text-slate-900',
          )}
        >
          Event<span className="text-brand-400">Platform</span>
        </span>
      ) : null}
    </Link>
  );
}
