'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, ChevronRight } from 'lucide-react';
import { ApiRequestError } from '@kfe/api-client';
import {
  formatINR,
  openNow,
  percentChange,
  type Dashboard,
  type DashboardRange,
} from '@kfe/shared';
import { Card, CardHeader, EmptyState, PageHeader, Segmented, cn } from '@kfe/ui';
import { SalesChart } from '@/components/dashboard/sales-chart';
import { useLiveOrders } from '@/components/live-orders';
import { api } from '@/lib/api';
import { useStore } from '@/lib/use-store';

const RANGES: { value: DashboardRange; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
];

const CURRENT_LABEL: Record<DashboardRange, string> = {
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
};

const CHANNEL_LABEL: Record<string, string> = {
  counter: 'Counter',
  phone: 'Phone & WhatsApp',
  online: 'Website',
};

export default function DashboardPage() {
  const live = useLiveOrders();
  const { store } = useStore();
  const [range, setRange] = useState<DashboardRange>('today');
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Reload when the range changes and whenever an order changes anywhere.
  useEffect(() => {
    let alive = true;
    api.dashboard(range).then(
      (d) => {
        if (!alive) return;
        setData(d);
        setError(null);
      },
      (e: unknown) =>
        alive && setError(e instanceof ApiRequestError ? e.message : 'Could not load the numbers.'),
    );
    return () => {
      alive = false;
    };
  }, [range, live.version]);

  const d = data?.range === range ? data : null;
  const hours = store ? openNow(store.settings).today : null;
  const firstHour = hours && !hours.closed ? Number(hours.open.slice(0, 2)) : 7;
  const lastHour = hours && !hours.closed ? Math.min(23, Number(hours.close.slice(0, 2))) : 22;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={
          d
            ? `${CURRENT_LABEL[range]}${range === 'today' ? ' so far' : ''}, compared with ${d.compareLabel}`
            : 'Sales, orders and what needs attention'
        }
        actions={
          <Segmented label="Period" value={range} onValueChange={setRange} options={RANGES} />
        }
      />

      {error ? (
        <Card>
          <EmptyState title="Could not load the dashboard" description={error} />
        </Card>
      ) : !d ? (
        <Card className="p-6 text-[13px] text-ink-muted">Loading…</Card>
      ) : (
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi
              label="Net sales"
              value={formatINR(d.kpis.salesPaise)}
              now={d.kpis.salesPaise}
              before={d.kpis.prevSalesPaise}
              vs={d.compareLabel}
              beforeLabel="₹0"
            />
            <Kpi
              label="Orders"
              value={String(d.kpis.orders)}
              now={d.kpis.orders}
              before={d.kpis.prevOrders}
              vs={d.compareLabel}
            />
            <Kpi
              label="Average order"
              value={d.kpis.orders ? formatINR(Math.round(d.kpis.salesPaise / d.kpis.orders)) : '—'}
              now={d.kpis.orders ? d.kpis.salesPaise / d.kpis.orders : 0}
              before={d.kpis.prevOrders ? d.kpis.prevSalesPaise / d.kpis.prevOrders : 0}
              vs={d.compareLabel}
            />
            <Kpi
              label="Cancelled"
              value={String(d.kpis.cancelled)}
              now={d.kpis.cancelled}
              before={d.kpis.prevCancelled}
              vs={d.compareLabel}
              upIsBad
            />
          </div>

          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
            <Card className="min-w-0">
              <CardHeader title={range === 'today' ? 'Sales by hour' : 'Sales by day'} />
              <div className="p-4 pt-3">
                <SalesChart
                  series={d.series}
                  currentLabel={CURRENT_LABEL[range]}
                  compareLabel={d.compareLabel}
                  firstHour={firstHour}
                  lastHour={lastHour}
                />
              </div>
            </Card>

            <Card>
              <CardHeader title="Where sales came from" />
              {d.channels.length === 0 ? (
                <p className="px-4 py-6 text-center text-[13px] text-ink-muted">No sales yet</p>
              ) : (
                <ul className="grid gap-3 px-4 py-3.5">
                  {d.channels.map((c) => (
                    <li key={c.channel} className="text-[13px]">
                      <div className="flex justify-between">
                        <span>
                          {CHANNEL_LABEL[c.channel] ?? c.channel}
                          <span className="text-ink-muted"> · {c.orders}</span>
                        </span>
                        <b className="tabular-nums">{formatINR(c.salesPaise)}</b>
                      </div>
                      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line-subtle">
                        <div
                          className="h-full rounded-full bg-ink-soft"
                          style={{
                            width: `${d.kpis.salesPaise ? (c.salesPaise / d.kpis.salesPaise) * 100 : 0}%`,
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <dl className="grid gap-1.5 border-t border-line-subtle px-4 py-3.5 text-[13px] [&>div]:flex [&>div]:justify-between [&_dd]:tabular-nums [&_dt]:text-ink-muted">
                <div>
                  <dt>Item sales</dt>
                  <dd>{formatINR(d.breakdown.itemsPaise)}</dd>
                </div>
                {d.breakdown.discountPaise ? (
                  <div>
                    <dt>Discounts</dt>
                    <dd>− {formatINR(d.breakdown.discountPaise)}</dd>
                  </div>
                ) : null}
                <div>
                  <dt>Delivery fees</dt>
                  <dd>{formatINR(d.breakdown.deliveryFeePaise)}</dd>
                </div>
                {d.breakdown.packagingFeePaise ? (
                  <div>
                    <dt>Packaging</dt>
                    <dd>{formatINR(d.breakdown.packagingFeePaise)}</dd>
                  </div>
                ) : null}
                {d.breakdown.roundOffPaise ? (
                  <div>
                    <dt>Round off</dt>
                    <dd>{formatINR(d.breakdown.roundOffPaise)}</dd>
                  </div>
                ) : null}
                <div className="border-t border-line-subtle pt-1.5 font-semibold [&_dt]:text-ink">
                  <dt>Net sales</dt>
                  <dd>{formatINR(d.breakdown.totalPaise)}</dd>
                </div>
                <div className="text-xs">
                  <dt>GST included</dt>
                  <dd>{formatINR(d.breakdown.taxPaise)}</dd>
                </div>
              </dl>
            </Card>
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader title="Top dishes" description="By quantity sold" />
              {d.topDishes.length === 0 ? (
                <p className="px-4 py-6 text-center text-[13px] text-ink-muted">No sales yet</p>
              ) : (
                <ol className="divide-y divide-line-subtle">
                  {d.topDishes.map((t, i) => (
                    <li key={t.name} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
                      <span className="w-4 text-xs font-semibold text-ink-faint tabular-nums">
                        {i + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
                      <span className="text-ink-muted tabular-nums">{t.quantity} sold</span>
                      <b className="w-20 text-right tabular-nums">{formatINR(t.salesPaise)}</b>
                    </li>
                  ))}
                </ol>
              )}
            </Card>

            <Card>
              <CardHeader title="Needs attention" description="Right now" />
              <ul className="divide-y divide-line-subtle">
                <Attention
                  href="/orders"
                  count={d.attention.newOrders}
                  label="New orders to accept"
                  urgent
                />
                <Attention
                  href="/orders"
                  count={d.attention.readyWaiting}
                  label="Ready, waiting to go out"
                />
                <Attention
                  href="/orders"
                  count={d.attention.outForDelivery}
                  label="Out for delivery"
                />
                <Attention
                  href="/orders"
                  count={d.attention.unpaidOrders}
                  label="Finished but not fully paid"
                  detail={
                    d.attention.unpaidPaise
                      ? `${formatINR(d.attention.unpaidPaise)} due`
                      : undefined
                  }
                  urgent
                />
                <Attention
                  href="/orders"
                  count={d.attention.refundOrders}
                  label="Cancelled, refund not given yet"
                  detail={
                    d.attention.refundPaise ? `${formatINR(d.attention.refundPaise)}` : undefined
                  }
                  urgent
                />
                <Attention
                  href="/menu"
                  count={d.attention.soldOutSizes}
                  label="Dishes or sizes sold out"
                />
              </ul>
            </Card>

            <Card>
              <CardHeader
                title="Running low"
                actions={
                  <Link href="/menu" className="text-xs font-medium text-ink-muted hover:text-ink">
                    Menu
                  </Link>
                }
              />
              {d.lowStock.length === 0 ? (
                <p className="px-4 py-6 text-center text-[13px] text-ink-muted">
                  Nothing is running low
                </p>
              ) : (
                <ul className="divide-y divide-line-subtle">
                  {d.lowStock.map((l) => (
                    <li
                      key={l.variantId}
                      className="flex items-center gap-3 px-4 py-2.5 text-[13px]"
                    >
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium">{l.productName}</span>
                        {l.variantName ? (
                          <span className="text-ink-muted"> · {l.variantName}</span>
                        ) : null}
                      </span>
                      <span
                        className={cn(
                          'tabular-nums',
                          l.stockQty === 0 ? 'font-semibold text-danger' : 'text-warning',
                        )}
                      >
                        {l.stockQty === 0 ? 'Out' : `${l.stockQty} left`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}

function Kpi({
  label,
  value,
  now,
  before,
  vs,
  upIsBad = false,
  beforeLabel = '0',
}: {
  label: string;
  value: string;
  now: number;
  before: number;
  vs: string;
  upIsBad?: boolean;
  /** shown when the earlier period was zero, e.g. ₹0 */
  beforeLabel?: string;
}) {
  const pct = percentChange(now, before);
  const good = pct !== null && (upIsBad ? pct < 0 : pct > 0);
  const bad = pct !== null && (upIsBad ? pct > 0 : pct < 0);
  return (
    <Card className="px-4 py-3.5">
      <p className="text-[12.5px] font-medium text-ink-muted">{label}</p>
      <p className="mt-1 text-[24px] leading-tight font-bold tracking-tight tabular-nums">
        {value}
      </p>
      <p className="mt-1 flex items-center gap-1 text-xs text-ink-muted">
        {pct === null ? (
          <span>
            vs {beforeLabel} {vs}
          </span>
        ) : (
          <>
            <span
              className={cn(
                'flex items-center font-semibold tabular-nums',
                good && 'text-success',
                bad && 'text-danger',
              )}
            >
              {pct > 0 ? (
                <ArrowUpRight className="size-3.5" />
              ) : pct < 0 ? (
                <ArrowDownRight className="size-3.5" />
              ) : null}
              {pct === 0 ? 'Same' : `${Math.abs(pct)}%`}
            </span>
            <span>vs {vs}</span>
          </>
        )}
      </p>
    </Card>
  );
}

function Attention({
  href,
  count,
  label,
  detail,
  urgent = false,
}: {
  href: string;
  count: number;
  label: string;
  detail?: string | undefined;
  urgent?: boolean;
}): ReactNode {
  return (
    <li>
      <Link href={href} className="flex items-center gap-3 px-4 py-2.5 text-[13px] hover:bg-raised">
        <span
          className={cn(
            'w-6 text-right font-bold tabular-nums',
            count === 0 ? 'text-ink-faint' : urgent ? 'text-danger' : 'text-ink',
          )}
        >
          {count}
        </span>
        <span className={cn('flex-1', count === 0 && 'text-ink-muted')}>
          {label}
          {detail && count ? <span className="text-ink-muted"> · {detail}</span> : null}
        </span>
        <ChevronRight className="size-4 text-ink-faint" />
      </Link>
    </li>
  );
}
