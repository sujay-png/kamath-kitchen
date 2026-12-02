'use client';

import { Bike, Footprints, Phone, Store } from 'lucide-react';
import {
  ACTION_LABEL,
  formatINR,
  primaryAction,
  type OrderAction,
  type OrderSummary,
} from '@kfe/shared';
import { Button, Meta, Meter, Status, cn } from '@kfe/ui';
import { ageLabel, minutesSince } from '@/lib/format';

/** Kitchen target: minutes from placing the order to handing it over. */
export const TARGET_MIN = 25;

export function typeMeta(o: Pick<OrderSummary, 'channel' | 'fulfilment'>) {
  if (o.channel === 'counter') return { label: 'Counter', icon: <Store /> };
  if (o.fulfilment === 'delivery')
    return { label: o.channel === 'phone' ? 'Phone · Delivery' : 'Delivery', icon: <Bike /> };
  return {
    label: o.channel === 'phone' ? 'Phone · Pickup' : 'Pickup',
    icon: o.channel === 'phone' ? <Phone /> : <Footprints />,
  };
}

export function PaymentText({
  o,
}: {
  o: Pick<OrderSummary, 'paymentStatus' | 'paymentMode' | 'amountDuePaise'> &
    Partial<Pick<OrderSummary, 'status'>>;
}) {
  if (o.paymentStatus === 'refunded') return <Meta>Refunded</Meta>;
  if (o.paymentStatus === 'partially_refunded') return <Meta>Part refunded</Meta>;
  if (o.status === 'cancelled')
    return o.paymentStatus === 'unpaid' ? (
      <Meta>Not paid</Meta>
    ) : (
      <Status tone="danger" dot={false}>
        Refund due
      </Status>
    );
  if (o.paymentStatus === 'paid') {
    return (
      <Status tone="success" dot={false}>
        Paid{o.paymentMode && o.paymentMode !== 'cod' ? ` · ${o.paymentMode.toUpperCase()}` : ''}
      </Status>
    );
  }
  return (
    <Status tone="warning" dot={false}>
      {o.paymentMode === 'cod' ? 'Cash on delivery' : 'Due'} · {formatINR(o.amountDuePaise)}
    </Status>
  );
}

export function OrderCard({
  o,
  now,
  busy,
  onOpen,
  onAction,
}: {
  o: OrderSummary;
  now: number;
  busy: boolean;
  onOpen: () => void;
  onAction: (a: OrderAction) => void;
}) {
  const mins = minutesSince(o.placedAt, now);
  const tone = mins >= 20 ? 'danger' : mins >= 12 ? 'warning' : 'success';
  const t = typeMeta(o);
  const action = primaryAction(o);
  const shown = o.items.slice(0, 3);
  const more = o.items.length - shown.length;

  return (
    <article
      className={cn(
        'cursor-pointer rounded-lg border bg-surface p-3 transition-shadow hover:shadow-md',
        o.status === 'new'
          ? 'border-brand shadow-[0_0_0_3px_var(--color-brand-subtle)]'
          : 'border-line',
      )}
      onClick={onOpen}
      aria-label={`Order ${o.number}`}
    >
      <div className="flex items-center gap-2">
        <span className="text-[13.5px] font-bold">#{o.number}</span>
        <Meta icon={t.icon}>{t.label}</Meta>
        <span
          className={cn(
            'ml-auto text-xs font-semibold tabular-nums',
            o.status === 'out_for_delivery'
              ? 'text-ink-muted'
              : { success: 'text-ink-muted', warning: 'text-warning', danger: 'text-danger' }[tone],
          )}
        >
          {ageLabel(mins)}
        </span>
      </div>
      <div className="my-2.5">
        <Meter
          value={(mins / TARGET_MIN) * 100}
          tone={o.status === 'out_for_delivery' ? 'success' : tone}
          label="Time since order"
        />
      </div>
      <p className="truncate text-[13px] font-semibold">
        {o.customerName ?? (o.channel === 'counter' ? 'Walk-in' : (o.customerPhone ?? 'Guest'))}
        {o.area ? <span className="font-normal text-ink-muted"> · {o.area}</span> : null}
        {o.riderName && o.status === 'out_for_delivery' ? (
          <span className="font-normal text-ink-muted"> · {o.riderName}</span>
        ) : null}
      </p>
      <ul className="mt-1 space-y-0.5 text-[12.5px] text-ink-soft">
        {shown.map((i, idx) => (
          <li key={idx} className="truncate">
            <b className="mr-1 font-semibold text-ink">{i.quantity}×</b>
            {i.name}
            {i.variantName ? <span className="text-ink-muted"> · {i.variantName}</span> : null}
          </li>
        ))}
        {more > 0 ? <li className="text-ink-muted">+{more} more</li> : null}
      </ul>
      <div className="mt-2.5 flex items-center gap-2">
        <span className="text-sm font-bold tabular-nums">{formatINR(o.totalPaise)}</span>
        <span className="text-ink-faint">·</span>
        <PaymentText o={o} />
      </div>
      {action ? (
        <Button
          variant={o.status === 'new' ? 'primary' : 'dark'}
          block
          className="mt-2.5"
          loading={busy}
          onClick={(e) => {
            e.stopPropagation();
            onAction(action);
          }}
        >
          {action === 'deliver' && o.amountDuePaise > 0
            ? `Collect ${formatINR(o.amountDuePaise)} & close`
            : ACTION_LABEL[action]}
        </Button>
      ) : null}
    </article>
  );
}
