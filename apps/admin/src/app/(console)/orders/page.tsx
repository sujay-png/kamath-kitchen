'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, LayoutGrid, List, RefreshCw, Search, Volume2, VolumeX } from 'lucide-react';
import { ApiRequestError } from '@kfe/api-client';
import {
  STATUS_LABEL,
  formatINR,
  type OrderAction,
  type OrderList,
  type OrderStatus,
  type OrderSummary,
} from '@kfe/shared';
import {
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Segmented,
  Status,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  cn,
  type Tone,
} from '@kfe/ui';
import { OrderCard, PaymentText, typeMeta } from '@/components/orders/order-card';
import { OrderDrawer } from '@/components/orders/order-drawer';
import { useLiveOrders } from '@/components/live-orders';
import { useStaff } from '@/components/staff-provider';
import { api } from '@/lib/api';
import { timeIST, todayIST } from '@/lib/format';

const COLUMNS = [
  { key: 'new', label: 'New', dot: 'bg-brand' },
  { key: 'preparing', label: 'Preparing', dot: 'bg-amber-500' },
  { key: 'ready', label: 'Ready', dot: 'bg-success' },
  { key: 'out_for_delivery', label: 'Out for delivery', dot: 'bg-info' },
] as const;

const STATUS_TONE: Record<OrderStatus, Tone> = {
  new: 'danger',
  preparing: 'warning',
  ready: 'success',
  out_for_delivery: 'info',
  delivered: 'muted',
  picked_up: 'muted',
  cancelled: 'muted',
};

export default function OrdersPage() {
  const { me } = useStaff();
  const live = useLiveOrders();
  const canCancel = ['owner', 'manager', 'cashier'].includes(me.role);
  const canTakePayment = canCancel;
  const [view, setView] = useState<'board' | 'list'>('board');
  const [date, setDate] = useState(todayIST());
  const [q, setQ] = useState('');
  const [data, setData] = useState<OrderList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [open, setOpen] = useState<{ id: string; focus?: 'step' } | null>(null);
  const qRef = useRef(q);
  qRef.current = q;

  const load = useCallback(async () => {
    try {
      const res = await api.orders.list(
        view === 'board'
          ? { view: 'board', q: qRef.current }
          : { view: 'list', date, q: qRef.current },
      );
      setData(res);
      setError(null);
      setNow(Date.now());
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : 'Could not load orders.');
    }
  }, [view, date]);

  // Reload whenever the live connection reports a change (and on first load).
  useEffect(() => {
    void load();
  }, [load, live.version]);

  // Keep card ages ticking between changes.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  // Debounced search.
  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [q, load]);

  async function quickAction(o: OrderSummary, action: OrderAction) {
    // Steps that need details open the panel instead.
    if (
      action === 'dispatch' ||
      ((action === 'deliver' || action === 'hand_over') && o.amountDuePaise > 0)
    ) {
      setOpen({ id: o.id, focus: 'step' });
      return;
    }
    setBusyId(o.id);
    try {
      await api.orders.act(o.id, { action });
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.message : 'Could not update the order.');
    } finally {
      setBusyId(null);
      await load();
    }
  }

  const orders = data?.orders ?? [];
  const counts = data?.counts ?? {};
  const active = COLUMNS.reduce((a, c) => a + (counts[c.key] ?? 0), 0);
  const completed = (counts['delivered'] ?? 0) + (counts['picked_up'] ?? 0);
  const today = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Asia/Kolkata',
  }).format(new Date());

  return (
    <>
      <PageHeader
        title="Orders"
        description={
          view === 'board' ? `Today · ${today}` : 'All orders for a day, with bills and payments'
        }
        actions={
          <>
            <Segmented
              label="Orders view"
              value={view}
              onValueChange={setView}
              options={[
                {
                  value: 'board',
                  label: (
                    <>
                      <LayoutGrid /> Board
                    </>
                  ),
                },
                {
                  value: 'list',
                  label: (
                    <>
                      <List /> List
                    </>
                  ),
                },
              ]}
            />
            <Button
              onClick={() => live.setSoundOn(!live.soundOn)}
              aria-label={live.soundOn ? 'Turn off new-order sound' : 'Turn on new-order sound'}
              title={live.soundOn ? 'Sound on for new orders' : 'Sound off'}
            >
              {live.soundOn ? <Volume2 /> : <VolumeX />}
            </Button>
            {live.notifyPermission === 'default' ? (
              <Button
                onClick={() => void live.askNotifyPermission()}
                title="Show a desktop alert when a new order arrives while this tab is in the background"
              >
                <Bell /> Desktop alerts
              </Button>
            ) : null}
            <Button onClick={() => void load()} aria-label="Refresh">
              <RefreshCw />
            </Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-3 overflow-hidden rounded-lg border border-line bg-surface sm:grid-cols-7">
        {[
          { label: 'Active', n: active, dot: 'bg-ink' },
          ...COLUMNS.map((c) => ({ label: c.label, n: counts[c.key] ?? 0, dot: c.dot })),
          { label: 'Completed', n: completed, dot: 'bg-ink-faint' },
          { label: 'Cancelled', n: counts['cancelled'] ?? 0, dot: 'bg-line-strong' },
        ].map((s) => (
          <div
            key={s.label}
            className="border-line-subtle px-4 py-3 sm:border-r sm:last:border-r-0"
          >
            <p className="flex items-center gap-1.5 text-[12.5px] font-medium whitespace-nowrap text-ink-muted">
              <span className={cn('size-1.5 rounded-full', s.dot)} />
              {s.label}
            </p>
            <p className="mt-0.5 text-xl font-bold tabular-nums">{data ? s.n : '–'}</p>
          </div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input
          leading={<Search />}
          placeholder="Order no., name or phone"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          wrapperClassName="w-full sm:w-64"
          aria-label="Search orders"
        />
        {view === 'list' ? (
          <input
            type="date"
            value={date}
            max={todayIST()}
            onChange={(e) => setDate(e.target.value || todayIST())}
            className="h-9 rounded-md border border-line bg-surface px-2.5 text-[13px] outline-none focus:border-ink"
            aria-label="Day"
          />
        ) : null}
        {error ? (
          <p role="alert" className="text-[13px] font-medium text-danger sm:ml-auto">
            {error}
          </p>
        ) : (
          <p className="flex items-center gap-1.5 text-[12.5px] text-ink-muted sm:ml-auto">
            <span
              className={cn(
                'size-1.5 rounded-full',
                live.connection === 'live'
                  ? 'bg-success'
                  : live.connection === 'connecting'
                    ? 'bg-amber-500'
                    : 'bg-danger',
              )}
            />
            {live.connection === 'live'
              ? 'Live — new orders appear instantly'
              : live.connection === 'connecting'
                ? 'Connecting…'
                : 'Live updates paused — refreshing every minute'}
          </p>
        )}
      </div>

      {view === 'board' ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map((c) => {
            const list = orders.filter((o) => o.status === c.key);
            return (
              <section
                key={c.key}
                className="min-h-[420px] rounded-lg bg-sunken p-2"
                aria-label={c.label}
              >
                <h2 className="flex items-center gap-2 px-2 pt-1.5 pb-2.5 text-[13px] font-semibold">
                  <span className={cn('size-2 rounded-full', c.dot)} />
                  {c.label}
                  <span className="font-medium text-ink-muted">{list.length}</span>
                </h2>
                <div className="flex flex-col gap-2">
                  {list.length ? (
                    list.map((o) => (
                      <OrderCard
                        key={o.id}
                        o={o}
                        now={now}
                        busy={busyId === o.id}
                        onOpen={() => setOpen({ id: o.id })}
                        onAction={(a) => void quickAction(o, a)}
                      />
                    ))
                  ) : (
                    <p className="px-2 py-8 text-center text-[12.5px] text-ink-faint">
                      {data ? 'No orders' : 'Loading…'}
                    </p>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : orders.length === 0 ? (
        <Card>
          <EmptyState
            title={data ? 'No orders on this day' : 'Loading…'}
            description={
              data ? 'Counter, phone and website orders appear here with their bills.' : undefined
            }
          />
        </Card>
      ) : (
        <Table>
          <THead>
            <TR>
              <TH>Order</TH>
              <TH>Customer</TH>
              <TH>Items</TH>
              <TH>Status</TH>
              <TH>Payment</TH>
              <TH align="right">Amount</TH>
            </TR>
          </THead>
          <TBody>
            {orders.map((o) => (
              <TR key={o.id} className="cursor-pointer" onClick={() => setOpen({ id: o.id })}>
                <TD>
                  <p className="font-semibold">#{o.number}</p>
                  <p className="text-xs text-ink-muted">
                    {timeIST(o.placedAt)} · {typeMeta(o).label}
                  </p>
                </TD>
                <TD>
                  <p>{o.customerName ?? (o.channel === 'counter' ? 'Walk-in' : '—')}</p>
                  <p className="text-xs text-ink-muted">{o.invoiceNumber ?? 'No invoice yet'}</p>
                </TD>
                <TD className="max-w-[280px] truncate text-ink-soft">
                  {o.items
                    .map(
                      (i) =>
                        `${i.quantity}× ${i.name}${i.variantName ? ` (${i.variantName})` : ''}`,
                    )
                    .join(', ')}
                </TD>
                <TD>
                  <Status tone={STATUS_TONE[o.status]}>{STATUS_LABEL[o.status]}</Status>
                </TD>
                <TD>
                  <PaymentText o={o} />
                </TD>
                <TD align="right" className="font-semibold">
                  {formatINR(o.totalPaise)}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}

      <OrderDrawer
        orderId={open?.id ?? null}
        focus={open?.focus}
        canCancel={canCancel}
        canTakePayment={canTakePayment}
        onClose={() => setOpen(null)}
        onChanged={() => void load()}
      />
    </>
  );
}
