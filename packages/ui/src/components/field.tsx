import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../cn.js';

export type InputProps = ComponentProps<'input'> & {
  leading?: ReactNode;
  trailing?: ReactNode;
  wrapperClassName?: string;
};

/** Text input with optional leading icon and trailing slot (e.g. a <Kbd/> hint). */
export function Input({ leading, trailing, className, wrapperClassName, ...rest }: InputProps) {
  return (
    <label
      className={cn(
        'flex h-9 items-center gap-2 rounded-md border border-line bg-surface px-3 text-ink-muted transition-shadow',
        'focus-within:border-ink focus-within:shadow-[0_0_0_3px_rgb(24_24_27/0.06)]',
        '[&_svg]:size-4 [&_svg]:shrink-0',
        wrapperClassName,
      )}
    >
      {leading}
      <input
        className={cn(
          'min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-faint',
          className,
        )}
        {...rest}
      />
      {trailing}
    </label>
  );
}

export function Kbd({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <kbd
      className={cn(
        'inline-grid h-5 min-w-5 place-items-center rounded border border-line bg-surface px-1.5 font-sans text-[11px] font-semibold text-ink-muted',
        className,
      )}
    >
      {children}
    </kbd>
  );
}
