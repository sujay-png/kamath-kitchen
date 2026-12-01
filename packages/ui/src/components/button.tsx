import type { ComponentProps } from 'react';
import { cn } from '../cn.js';

const variants = {
  primary: 'bg-brand text-white border-brand hover:bg-brand-hover hover:border-brand-hover',
  secondary: 'bg-surface text-ink border-line hover:bg-sunken',
  dark: 'bg-ink text-white border-ink hover:bg-black',
  ghost: 'bg-transparent text-ink-soft border-transparent hover:bg-sunken hover:text-ink',
  danger: 'bg-surface text-danger border-line hover:bg-brand-subtle',
} as const;

const sizes = {
  sm: 'h-8 px-2.5 text-[12.5px] gap-1.5 rounded-md',
  md: 'h-9 px-3.5 text-[13px] gap-1.5 rounded-md',
  lg: 'h-11 px-4 text-sm gap-2 rounded-lg',
} as const;

export type ButtonProps = ComponentProps<'button'> & {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  block?: boolean;
  loading?: boolean;
};

/** Button styling for non-button elements, e.g. a Next.js <Link> that should look like a button. */
export function buttonClass({
  variant = 'secondary',
  size = 'md',
  block,
  className,
}: {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  block?: boolean;
  className?: string;
} = {}): string {
  return cn(
    'inline-flex items-center justify-center border font-semibold whitespace-nowrap transition-colors select-none',
    'disabled:cursor-not-allowed disabled:opacity-50',
    '[&_svg]:size-4 [&_svg]:shrink-0',
    variants[variant],
    sizes[size],
    block && 'w-full',
    className,
  );
}

export function Button({
  variant = 'secondary',
  size = 'md',
  block,
  loading,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass({ variant, size, block, className })}
      {...rest}
    >
      {loading ? <Spinner /> : null}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  className,
  type = 'button',
  ...rest
}: ComponentProps<'button'> & { label: string }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'relative grid size-9 place-items-center rounded-md text-ink-soft transition-colors hover:bg-sunken hover:text-ink [&_svg]:size-[18px]',
        className,
      )}
      {...rest}
    />
  );
}

function Spinner() {
  return (
    <span
      aria-hidden
      className="size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent"
    />
  );
}
