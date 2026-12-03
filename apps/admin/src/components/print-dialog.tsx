'use client';

import { useEffect, useRef } from 'react';

/** Messages the print page sends from inside the frame (same origin only). */
export const PRINT_MSG = { close: 'kfe-print-close', done: 'kfe-print-done' } as const;

/**
 * The print layout in a pop-up over the current page, instead of a new tab: no popup
 * blocker (works after Ctrl+Enter), and staff never leave Quick bill. With print=true it
 * prints by itself; otherwise it just shows the bill (View bill). Closes once a print dialog
 * is done. Layout, Print and Download PDF are inside.
 */
export function PrintDialog({
  orderId,
  kind = 'combined',
  print = true,
  onClose,
}: {
  orderId: string | null;
  kind?: 'combined' | 'receipt' | 'kot' | 'invoice';
  /** Print straight away (false = view only). */
  print?: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (orderId && !d.open) d.showModal();
    if (!orderId && d.open) d.close();
  }, [orderId]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.data === PRINT_MSG.close || e.data === PRINT_MSG.done) close.current();
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label="Print"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-auto h-[min(88dvh,900px)] w-[min(860px,96vw)] overflow-hidden rounded-lg border border-line bg-surface p-0 shadow-lg backdrop:bg-zinc-900/30"
    >
      {orderId ? (
        <iframe
          key={`${orderId}-${kind}-${print}`}
          title="Print preview"
          src={`/print/${orderId}?kind=${kind}${print ? '&auto=1' : ''}&embed=1`}
          className="size-full border-0"
        />
      ) : null}
    </dialog>
  );
}
