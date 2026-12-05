import { CalendarCheck2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTheme } from '../../lib/theme';
import { useBranding } from '../../features/branding/BrandingProvider';
import { cn } from '../../lib/cn';

interface LogoProps {
  className?: string;
  compact?: boolean;
  to?: string;
  tone?: 'dark' | 'light';
}

export function Logo({ className, compact = false, to = '/', tone = 'dark' }: LogoProps) {
  const { theme } = useTheme();
  const branding = useBranding();
  const useDarkBackgroundLogo = tone === 'light' || theme === 'dark';
  const logoUrl = useDarkBackgroundLogo
    ? branding.logoDarkUrl || branding.logoLightUrl
    : branding.logoLightUrl || branding.logoDarkUrl;

  return (
    <Link to={to} className={cn('inline-flex items-center gap-2.5', className)}>
      {logoUrl ? (
        <img
          src={logoUrl}
          alt={branding.platformName}
          className={cn('w-auto object-contain', compact ? 'h-9 max-w-9' : 'h-9 max-w-[190px]')}
        />
      ) : (
        <>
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
              {branding.platformName}
            </span>
          ) : null}
        </>
      )}
    </Link>
  );
}
