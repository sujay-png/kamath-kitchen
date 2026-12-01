'use client';
import type { ReactNode } from 'react';
import { cn } from '../cn.js';

export type SegmentedOption<T extends string> = { value: T; label: ReactNode };

/** Small exclusive choice control (radiogroup), e.g. Board | List. */
export function Segmented<T extends string>({
  value,
  onValueChange,
  options,
  label,
  className,
}: {
  value: T;
  onValueChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  label: string;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('inline-flex gap-0.5 rounded-md bg-sunken p-[3px]', className)}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onValueChange(o.value)}
            className={cn(
              'inline-flex h-7 items-center gap-1.5 rounded-[6px] px-3 text-[12.5px] font-semibold transition-colors [&_svg]:size-3.5',
              on ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
