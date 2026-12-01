import type { ComponentProps } from 'react';
import { cn } from '../cn.js';

type Align = { align?: 'left' | 'right' };

export function Table({ className, ...rest }: ComponentProps<'table'>) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className={cn('w-full border-collapse text-[13.5px]', className)} {...rest} />
    </div>
  );
}

export function THead(props: ComponentProps<'thead'>) {
  return <thead {...props} />;
}

export function TBody(props: ComponentProps<'tbody'>) {
  return <tbody {...props} />;
}

export function TR({ className, ...rest }: ComponentProps<'tr'>) {
  return (
    <tr
      className={cn(
        'border-b border-line-subtle last:border-0 [tbody_&]:hover:bg-raised',
        className,
      )}
      {...rest}
    />
  );
}

export function TH({ className, align, ...rest }: ComponentProps<'th'> & Align) {
  return (
    <th
      scope="col"
      className={cn(
        'border-b border-line bg-raised px-3.5 py-2.5 text-left text-xs font-semibold text-ink-muted',
        align === 'right' && 'text-right',
        className,
      )}
      {...rest}
    />
  );
}

export function TD({ className, align, ...rest }: ComponentProps<'td'> & Align) {
  return (
    <td
      className={cn(
        'px-3.5 py-3 align-middle',
        align === 'right' && 'text-right tabular-nums',
        className,
      )}
      {...rest}
    />
  );
}
