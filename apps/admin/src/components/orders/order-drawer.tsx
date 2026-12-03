'use client';

import { useEffect, useState } from 'react';
import { FileText, MessageCircle, Phone, Printer } from 'lucide-react';
import { ApiRequestError } from '@kfe/api-client';
import {
  ACTION_LABEL,
  STATUS_LABEL,
  availableActions,
  formatINR,
  primaryAction,
  type OrderActionInput,
  type OrderDetail,
} from '@kfe/shared';
import { Button, Drawer, DrawerSection, Input, Meta, Segmented, cn } from '@kfe/ui';
import { api } from '@/lib/api';
import { dateTimeIST, telHref, timeIST, waHref } from '@/lib/format';
import { PrintDialog } from '@/components/print-dialog';
import { useStaff } from '@/components/staff-provider';
import { PaymentText, typeMeta } from './order-card';
import { RefundPanel } from './refund-panel';

type Mode = 'cash' | 'upi' | 'card';
const MODES = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
] as const;

export function OrderDrawer({
  orderId,
  focus,
  canCancel,
  canTakePayment,
  onClose,
  onChanged,
}: {
  orderId: string | null;
  /** Open with the step form shown (rider / collect money). */
  focus?: 'step' | undefined;
  canCancel: boolean;
  canTakePayment: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { me } = useStaff();
  const canRefund = me.role === 'owner' || me.role === 'manager';
  const [o, setO] = useState<OrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [riderName, setRiderName] = useState('');
  const [riderPhone, setRiderPhone] = useState('');
  const [mode, setMode] = useState<Mode>('cash');
  const [cancelling, setCancelling] = useState(false);
  /** Print pop-up: print straight away, or just view the bill. */
  const [printing, setPrinting] = useState<'print' | 'view' | null>(null);
  const [reason, setReason] = useState('');

  useEffect(() => {
    setO(null);
    setError(null);
    setCancelling(false);
    setReason('');
    setRiderName('');
    setRiderPhone('');
    setMode('cash');
    if (!orderId) return;
    api.orders.get(orderId).then(setO, (e: unknown) => setError(msg(e)));
  }, [orderId]);

  async function run(body: OrderActionInput) {
    if (!o) return;
    setBusy(true);
    setError(null);
    try {
      setO(await api.orders.act(o.id, body));
      setCancelling(false);
      onChanged();
    } catch (e) {
      setError(msg(e));
      if (e instanceof ApiRequestError && e.code === 'already_moved') {
        setO(await api.orders.get(o.id));
        onChanged();
      }
    } finally {
      setBusy(false);
    }
  }

  async function pay(m: Mode) {
    if (!o) return;
    setBusy(true);
    setError(null);
    try {
      setO(await api.orders.pay(o.id, { mode: m }));
      onChanged();
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  }

  const primary = o ? primaryAction(o) : null;
  const canCancelNow = !!o && canCancel && availableActions(o).includes('cancel');
  const due = o?.amountDuePaise ?? 0;
  const needsCollect =
    !!primary && (primary === 'deliver' || primary === 'hand_over') && due > 0 && canTakePayment;

  function primaryBody(): OrderActionInput | null {
    if (!primary) return null;
    if (primary === 'dispatch') {
      return riderName.trim()
        ? {
            action: 'dispatch',
            rider: {
              name: riderName.trim(),
              ...(riderPhone.trim() ? { phone: riderPhone.trim() } : {}),
            },
          }
        : { action: 'dispatch' };
    }
    if (needsCollect) return { action: primary, collected: { mode } };
    return { action: primary };
  }

  const steps = o
    ? o.fulfilment === 'delivery'
      ? (['new', 'preparing', 'ready', 'out_for_delivery', 'delivered'] as const)
      : (['new', 'preparing', 'ready', 'picked_up'] as const)
    : [];
  const stepIndex = o ? (steps as readonly string[]).indexOf(o.status) : -1;

  return (
    <>
      <Drawer
        open={orderId !== null}
        onClose={onClose}
        width={480}
        title={
          o ? (
            <span className="flex items-center gap-2">
              Order #{o.number}
              <Meta icon={typeMeta(o).icon}>{typeMeta(o).label}</Meta>
            </span>
          ) : (
            'Order'
          )
        }
        description={
          o
            ? `Placed ${dateTimeIST(o.placedAt)}${o.invoiceNumber ? ` · Invoice ${o.invoiceNumber}` : ''}`
            : undefined
        }
        footer={
          o ? (
            cancelling ? (
              <>
                <Button onClick={() => setCancelling(false)}>Keep order</Button>
                <Button
                  variant="danger"
                  className="ml-auto"
                  loading={busy}
                  disabled={!reason.trim()}
                  onClick={() => void run({ action: 'cancel', reason: reason.trim() })}
                >
                  Cancel order
                </Button>
              </>
            ) : (
              <>
                <Button
                  onClick={() => setPrinting('print')}
                  title="Kitchen ticket + bill on the thermal printer. More layouts on the print page."
                >
                  <Printer /> Print
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => setPrinting('view')}
                  title="See the bill on screen; download it as a PDF from there."
                >
                  <FileText /> View bill
                </Button>
                {canCancelNow ? (
                  <Button variant="ghost" onClick={() => setCancelling(true)}>
                    Cancel order
                  </Button>
                ) : null}
                {primary ? (
                  <Button
                    variant={o.status === 'new' ? 'primary' : 'dark'}
                    className="ml-auto"
                    loading={busy}
                    onClick={() => {
                      const b = primaryBody();
                      if (b) void run(b);
                    }}
                  >
                    {needsCollect ? `Collect ${formatINR(due)} & close` : ACTION_LABEL[primary]}
                  </Button>
                ) : (
                  <span className="ml-auto text-[13px] font-medium text-ink-muted">
                    {STATUS_LABEL[o.status]}
                  </span>
                )}
              </>
            )
          ) : null
        }
      >
        {error ? (
          <p
            role="alert"
            className="mt-4 rounded-md bg-brand-subtle px-3 py-2 text-[13px] font-medium text-danger"
          >
            {error}
          </p>
        ) : null}
        {!o ? (
          <p className="py-6 text-[13px] text-ink-muted">{error ? '' : 'Loading order…'}</p>
        ) : (
          <>
            {o.status === 'cancelled' ? (
              <DrawerSection title="Cancelled">
                <p className="text-[13px] text-danger">{o.cancelReason ?? 'No reason given'}</p>
              </DrawerSection>
            ) : (
              <DrawerSection title="Progress">
                <ol
                  className="grid gap-1.5"
                  style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0,1fr))` }}
                >
                  {steps.map((s, i) => (
                    <li
                      key={s}
                      className={cn(
                        'text-[11.5px] font-medium',
                        i <= stepIndex ? 'text-ink' : 'text-ink-faint',
                      )}
                    >
                      <span
                        className={cn(
                          'mb-1.5 block h-1 rounded-full',
                          i < stepIndex ? 'bg-ink' : i === stepIndex ? 'bg-brand' : 'bg-line',
                        )}
                      />
                      {STATUS_LABEL[s]}
                    </li>
                  ))}
                </ol>
              </DrawerSection>
            )}

            {focus === 'step' || primary === 'dispatch' || needsCollect || cancelling ? (
              <DrawerSection
                title={
                  cancelling ? 'Why cancel?' : primary === 'dispatch' ? 'Rider' : 'Money collected'
                }
              >
                {cancelling ? (
                  <Input
                    autoFocus
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g. Customer called to cancel"
                    aria-label="Cancel reason"
                  />
                ) : primary === 'dispatch' ? (
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      value={riderName}
                      onChange={(e) => setRiderName(e.target.value)}
                      placeholder="Rider name"
                      aria-label="Rider name"
                    />
                    <Input
                      value={riderPhone}
                      onChange={(e) => setRiderPhone(e.target.value)}
                      placeholder="Phone (optional)"
                      aria-label="Rider phone"
                      inputMode="tel"
                    />
                  </div>
                ) : needsCollect ? (
                  <div className="flex items-center gap-3">
                    <span className="text-[13px]">{formatINR(due)} by</span>
                    <Segmented
                      label="Payment mode"
                      value={mode}
                      onValueChange={setMode}
                      options={MODES}
                    />
                  </div>
                ) : null}
              </DrawerSection>
            ) : null}

            <DrawerSection title="Customer">
              <dl className="grid grid-cols-[84px_1fr] gap-x-3 gap-y-2 text-[13px]">
                <dt className="text-ink-muted">Name</dt>
                <dd className="font-semibold">
                  {o.customerName ?? (o.channel === 'counter' ? 'Walk-in' : '—')}
                </dd>
                {o.customerPhone ? (
                  <>
                    <dt className="text-ink-muted">Phone</dt>
                    <dd className="flex flex-wrap items-center gap-3">
                      <span className="tabular-nums">{o.customerPhone}</span>
                      <a
                        className="inline-flex items-center gap-1 font-semibold"
                        href={telHref(o.customerPhone)}
                      >
                        <Phone className="size-3.5" /> Call
                      </a>
                      <a
                        className="inline-flex items-center gap-1 font-semibold"
                        href={waHref(o.customerPhone)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <MessageCircle className="size-3.5" /> WhatsApp
                      </a>
                    </dd>
                  </>
                ) : null}
                {o.address ? (
                  <>
                    <dt className="text-ink-muted">Address</dt>
                    <dd>
                      {[
                        o.address.line1,
                        o.address.area,
                        o.address.landmark,
                        o.address.city,
                        o.address.pincode,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </dd>
                  </>
                ) : null}
                {o.riderName ? (
                  <>
                    <dt className="text-ink-muted">Rider</dt>
                    <dd>
                      {o.riderName}
                      {o.riderPhone ? (
                        <span className="text-ink-muted"> · {o.riderPhone}</span>
                      ) : null}
                    </dd>
                  </>
                ) : null}
                {o.customerNote ? (
                  <>
                    <dt className="text-ink-muted">Note</dt>
                    <dd className="font-medium text-warning">{o.customerNote}</dd>
                  </>
                ) : null}
              </dl>
            </DrawerSection>

            <DrawerSection title="Items">
              <ul className="text-[13px]">
                {o.lines.map((l) => (
                  <li key={l.id} className="flex gap-2.5 py-1">
                    <span className="w-7 text-ink-muted tabular-nums">{l.quantity}×</span>
                    <span className="min-w-0 flex-1">
                      {l.name}
                      {l.variantName ? (
                        <span className="text-ink-muted"> · {l.variantName}</span>
                      ) : null}
                      {l.note ? <span className="block text-xs text-warning">{l.note}</span> : null}
                    </span>
                    <span className="tabular-nums">{formatINR(l.lineTotalPaise)}</span>
                  </li>
                ))}
              </ul>
              <dl className="mt-2 border-t border-dashed border-line pt-2 text-[13px] [&>div]:flex [&>div]:justify-between [&>div]:py-0.5 [&_dt]:text-ink-soft [&_dd]:tabular-nums">
                <div>
                  <dt>Item total</dt>
                  <dd>{formatINR(o.bill.subtotalPaise)}</dd>
                </div>
                {o.bill.discountPaise ? (
                  <div>
                    <dt>Coupon {o.couponCode}</dt>
                    <dd className="text-success">−{formatINR(o.bill.discountPaise)}</dd>
                  </div>
                ) : null}
                {o.fulfilment === 'delivery' ? (
                  <div>
                    <dt>Delivery fee</dt>
                    <dd>{o.bill.deliveryFeePaise ? formatINR(o.bill.deliveryFeePaise) : 'Free'}</dd>
                  </div>
                ) : null}
                <div>
                  <dt>GST included</dt>
                  <dd>{formatINR(o.bill.taxPaise)}</dd>
                </div>
                <div className="pt-1.5 text-[14.5px] font-bold">
                  <dt className="!text-ink">Total</dt>
                  <dd>{formatINR(o.bill.totalPaise)}</dd>
                </div>
              </dl>
            </DrawerSection>

            <DrawerSection title="Payment">
              <div className="flex items-center gap-3 rounded-md bg-sunken px-3 py-2.5">
                <PaymentText o={o} />
                <span className="ml-auto text-[13px] font-semibold tabular-nums">
                  {due > 0
                    ? `${formatINR(due)} due`
                    : o.bill.refundedPaise > 0
                      ? `${formatINR(o.bill.refundedPaise)} refunded`
                      : o.status === 'cancelled' && o.bill.refundablePaise > 0
                        ? `${formatINR(o.bill.refundablePaise)} to refund`
                        : 'Nothing due'}
                </span>
              </div>
              {o.payments.length ? (
                <ul className="mt-2 space-y-1 text-xs text-ink-muted">
                  {o.payments.map((p) => (
                    <li key={p.id} className={cn(p.amountPaise < 0 && 'text-danger')}>
                      {p.amountPaise < 0
                        ? `Refunded ${formatINR(-p.amountPaise)}`
                        : formatINR(p.amountPaise)}{' '}
                      by {p.mode.toUpperCase()} · {timeIST(p.createdAt)}
                      {p.receivedBy ? ` · ${p.receivedBy}` : ''}
                    </li>
                  ))}
                </ul>
              ) : null}
              {due > 0 && canTakePayment && o.status !== 'cancelled' && !needsCollect ? (
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-ink-muted">Record full payment:</span>
                  {MODES.map((m) => (
                    <Button
                      key={m.value}
                      size="sm"
                      disabled={busy}
                      onClick={() => void pay(m.value)}
                    >
                      {m.label}
                    </Button>
                  ))}
                </div>
              ) : null}
              {canRefund ? (
                <RefundPanel
                  o={o}
                  onRefunded={(next) => {
                    setO(next);
                    onChanged();
                  }}
                />
              ) : o.status === 'cancelled' && o.bill.refundablePaise > 0 ? (
                <p className="mt-2 text-xs font-medium text-danger">
                  {formatINR(o.bill.refundablePaise)} was paid — ask a manager to record the refund.
                </p>
              ) : null}
            </DrawerSection>

            <DrawerSection title="Activity">
              <ol className="relative space-y-2.5 pl-4 before:absolute before:top-1.5 before:bottom-1.5 before:left-[3px] before:w-px before:bg-line">
                {o.events.map((e) => (
                  <li key={e.id} className="relative text-[12.5px]">
                    <span className="absolute top-1.5 -left-4 size-[7px] rounded-full bg-ink" />
                    <span className="flex gap-2">
                      <span className="min-w-0 flex-1">
                        {eventText(e)}
                        {e.actor ? <span className="text-ink-muted"> · {e.actor}</span> : null}
                      </span>
                      <span className="text-ink-muted tabular-nums">{timeIST(e.createdAt)}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </DrawerSection>
          </>
        )}
      </Drawer>
      {/* Opened after the panel so it sits on top of it. */}
      <PrintDialog
        orderId={printing && o ? o.id : null}
        kind={printing === 'view' ? 'receipt' : 'combined'}
        print={printing === 'print'}
        onClose={() => setPrinting(null)}
      />
    </>
  );
}

function eventText(e: OrderDetail['events'][number]): string {
  if (e.type === 'created') return 'Order placed';
  if (e.type === 'status_changed' && e.toStatus) {
    const t = STATUS_LABEL[e.toStatus];
    return e.note ? `${t} — ${e.note}` : t;
  }
  if (e.type === 'payment_recorded') return `Payment ${e.note ?? ''}`.trim();
  return e.note ?? e.type.replace(/_/g, ' ');
}

const msg = (e: unknown) =>
  e instanceof ApiRequestError ? e.message : 'Something went wrong. Try again.';
