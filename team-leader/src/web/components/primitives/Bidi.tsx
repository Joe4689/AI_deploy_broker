import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

/**
 * Isolates a left-to-right run (phone numbers, "EGP 6.4M", Arabizi) inside right-to-left text,
 * so "+20 100 123 4567" never renders as "20+". On native this wraps the run in LRI…PDI.
 */
export function Ltr({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={cn('tabular', className)}>
      {children}
    </bdi>
  );
}

/** Isolates a run whose direction comes from its own content (prices in either style, names). */
export function Bidi({ children, className }: { children: ReactNode; className?: string }) {
  return <bdi className={className}>{children}</bdi>;
}
