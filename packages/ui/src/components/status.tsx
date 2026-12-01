import type { ReactNode } from 'react';
import { cn } from '../cn.js';

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'muted';

const toneText: Record<Tone, string> = {
  neutral: 'text-ink',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  info: 'text-info',
  muted: 'text-ink-muted',
};

/**
 * Quiet status: coloured text with an optional small dot. No tinted background, no pill.
 * e.g. <Status tone="success">Paid</Status>, <Status tone="warning">Cash due</Status>
 */
export function Status({
  tone = 'neutral',
  dot = true,
  className,
  children,
}: {
  tone?: Tone;
  dot?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-[12.5px] leading-none font-medium whitespace-nowrap',
        toneText[tone],
        className,
      )}
    >
      {dot ? <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

/** Muted metadata with an optional leading icon, e.g. "Delivery", "12 min". */
export function Meta({
  icon,
  className,
  children,
}: {
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap text-ink-muted [&_svg]:size-3.5',
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}
