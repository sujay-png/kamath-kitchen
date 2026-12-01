import { formatINR, type Paise } from '@kfe/shared';
import { cn } from '../cn.js';

/** Rupee amount from integer paise, with tabular figures. */
export function Money({ paise, className }: { paise: Paise; className?: string }) {
  return <span className={cn('tabular-nums', className)}>{formatINR(paise)}</span>;
}

/** Indian vegetarian mark (green square with dot). */
export function VegMark({
  className,
  label = 'Vegetarian',
}: {
  className?: string;
  label?: string;
}) {
  return (
    <span
      role="img"
      aria-label={label}
      className={cn(
        'inline-grid size-3.5 shrink-0 place-items-center rounded-[3px] border-[1.5px] border-veg',
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-veg" />
    </span>
  );
}

const meterTone = {
  success: 'bg-success',
  warning: 'bg-amber-500',
  danger: 'bg-danger',
} as const;

/** Thin progress bar, e.g. time in kitchen vs target. */
export function Meter({
  value,
  tone = 'success',
  label,
}: {
  value: number;
  tone?: keyof typeof meterTone;
  label: string;
}) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-[3px] overflow-hidden rounded-full bg-line-subtle"
    >
      <div className={cn('h-full rounded-full', meterTone[tone])} style={{ width: `${pct}%` }} />
    </div>
  );
}
