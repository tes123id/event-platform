import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export function StickyFormActions({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'sticky bottom-0 z-20 -mx-1 flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-white/95 px-1 py-4 backdrop-blur',
        className,
      )}
    >
      {children}
    </div>
  );
}
