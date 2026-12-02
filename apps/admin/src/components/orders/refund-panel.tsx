'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ApiRequestError } from '@kfe/api-client';
import { formatINR, rupeesToPaise, type OrderDetail } from '@kfe/shared';
import { Button, Input, Segmented } from '@kfe/ui';
import { api } from '@/lib/api';

type Mode = 'cash' | 'upi' | 'card';
const MODES = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
] as const;

/**
 * Owners/managers: give money back. Cancelled paid orders show the refund straight away
 * (it is owed); on other orders it sits behind a small link for goodwill refunds.
 */
export function RefundPanel({
  o,
  onRefunded,
}: {
  o: OrderDetail;
  onRefunded: (next: OrderDetail) => void;
}) {
  const refundable = o.bill.refundablePaise;
  const owed = o.status === 'cancelled' && refundable > 0;
  const [open, setOpen] = useState(owed);
  const [amount, setAmount] = useState(String(refundable / 100));
  const [mode, setMode] = useState<Mode>(
    o.paymentMode === 'upi' || o.paymentMode === 'card' ? o.paymentMode : 'cash',
  );
  const [reason, setReason] = useState(o.status === 'cancelled' ? 'Order cancelled' : '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Reset when the order changes under us (e.g. it was just cancelled, or part-refunded).
  const cancelled = o.status === 'cancelled';
  useEffect(() => {
    setOpen(owed);
    setAmount(String(refundable / 100));
    setReason((r) => (cancelled && !r.trim() ? 'Order cancelled' : r));
    setError(null);
  }, [o.id, owed, refundable, cancelled]);

  if (refundable <= 0) return null;

  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2.5 text-xs font-medium text-ink-muted hover:text-ink"
      >
        Give a refund…
      </button>
    );

  async function submit(e: FormEvent) {
    e.preventDefault();
    const rupees = Number(amount);
    if (!Number.isFinite(rupees) || rupees <= 0) {
      setError('Enter an amount in rupees');
      return;
    }
    const paise = rupeesToPaise(rupees);
    if (paise > refundable) {
      setError(`At most ${formatINR(refundable)} can be refunded`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onRefunded(await api.orders.refund(o.id, { mode, amountPaise: paise, reason }));
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? Array.isArray(err.details) && err.details.length
            ? (err.details as { message: string }[])[0]!.message
            : err.message
          : 'Could not record the refund.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="mt-2.5 grid gap-2.5 rounded-md border border-line p-3"
    >
      <p className="text-[13px] font-semibold">
        {!owed
          ? 'Give a refund'
          : o.bill.refundedPaise > 0
            ? `Refund due · ${formatINR(refundable)} still to give back`
            : `Refund due · ${formatINR(refundable)} was paid`}
      </p>
      <div className="grid grid-cols-[110px_1fr] items-center gap-2">
        <Input
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          inputMode="decimal"
          aria-label="Refund amount in rupees"
          leading={<span className="text-[13px] text-ink-muted">₹</span>}
        />
        <Segmented label="Refund by" value={mode} onValueChange={setMode} options={MODES} />
      </div>
      <Input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason, e.g. item missing"
        aria-label="Reason for refund"
      />
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" variant="dark" loading={busy}>
          Record refund
        </Button>
        {!owed ? (
          <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        ) : null}
        <span className="text-xs text-ink-muted">Give the money first, then record it here.</span>
      </div>
      {error ? (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}
