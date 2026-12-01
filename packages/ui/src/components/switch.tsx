'use client';
import { cn } from '../cn.js';

export type SwitchProps = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  className?: string;
};

/** Accessible on/off switch (role="switch"). `label` is announced to screen readers. */
export function Switch({ checked, onCheckedChange, label, disabled, className }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-[34px] shrink-0 items-center rounded-full transition-colors disabled:opacity-50',
        checked ? 'bg-success' : 'bg-line-strong',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          'absolute size-4 rounded-full bg-white shadow-sm transition-[left] duration-150',
          checked ? 'left-4' : 'left-0.5',
        )}
      />
    </button>
  );
}
