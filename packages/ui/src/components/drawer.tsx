'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '../cn.js';
import { IconButton } from './button.js';

export type DrawerProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  width?: number;
};

/**
 * Right-side panel built on <dialog>: focus trap, Escape and an inert page come for free.
 * Closes on Escape, the close button, or a click on the backdrop.
 */
export function Drawer({
  open,
  onClose,
  title,
  description,
  footer,
  children,
  width = 460,
}: DrawerProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{ width: `min(${width}px, 100vw)` }}
      className={cn(
        'fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none max-w-none border-l border-line bg-surface p-0 text-ink shadow-lg',
        'backdrop:bg-zinc-900/20',
        'open:animate-[kfe-drawer-in_220ms_var(--ease-out-soft)]',
      )}
    >
      <div className="flex h-full flex-col">
        <header className="flex items-start gap-3 border-b border-line-subtle px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold tracking-tight">{title}</h2>
            {description ? (
              <p className="mt-0.5 text-[12.5px] text-ink-muted">{description}</p>
            ) : null}
          </div>
          <IconButton label="Close" className="-mt-1 -mr-2 ml-auto" onClick={onClose}>
            <X />
          </IconButton>
        </header>
        <div className="flex-1 overflow-y-auto px-5 pb-5">{children}</div>
        {footer ? (
          <footer className="flex items-center gap-2 border-t border-line px-5 py-3">
            {footer}
          </footer>
        ) : null}
      </div>
    </dialog>
  );
}

/** A titled block inside a Drawer, separated by hairlines. */
export function DrawerSection({
  title,
  action,
  children,
}: {
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="border-b border-line-subtle py-4 last:border-0">
      <div className="mb-2.5 flex items-center text-xs font-semibold text-ink-muted">
        {title}
        {action ? <span className="ml-auto text-ink">{action}</span> : null}
      </div>
      {children}
    </section>
  );
}
