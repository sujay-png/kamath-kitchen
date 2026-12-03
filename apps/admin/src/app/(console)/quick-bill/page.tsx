'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Minus, Plus, Trash2 } from 'lucide-react';
import { ApiRequestError } from '@kfe/api-client';
import {
  deliveryFeeFor,
  formatINR,
  priceOrder,
  rupeesToPaise,
  type CouponCheck,
  type MenuResponse,
} from '@kfe/shared';
import { Button, Card, EmptyState, Input, Kbd, PageHeader, Segmented, Switch, cn } from '@kfe/ui';
import { CustomerHint } from '@/components/quick-bill/customer-hint';
import { DishPicker, type PickedSize } from '@/components/quick-bill/dish-picker';
import { Field } from '@/components/field-label';
import { PrintDialog } from '@/components/print-dialog';
import { api } from '@/lib/api';
import { useStore } from '@/lib/use-store';

type Kind = 'takeaway' | 'phone_pickup' | 'phone_delivery';
type PayMode = 'cash' | 'upi' | 'card' | 'later';
type Line = {
  variantId: string;
  name: string;
  size: string | null;
  unitPricePaise: number;
  taxRateBps: number;
  quantity: number;
};
type Draft = {
  kind: Kind;
  lines: Line[];
  name: string;
  phone: string;
  line1: string;
  area: string;
  landmark: string;
  feeRupees: string;
  feeTouched: boolean;
  coupon: string;
  note: string;
  pay: PayMode;
  toKitchen: boolean;
};
type Held = { id: string; at: string; label: string; draft: Draft };

const HELD_KEY = 'kfe.heldBills';
const PRINT_KEY = 'kfe.printAfterSave';

const emptyDraft = (kind: Kind = 'takeaway'): Draft => ({
  kind,
  lines: [],
  name: '',
  phone: '',
  line1: '',
  area: '',
  landmark: '',
  feeRupees: '',
  feeTouched: false,
  coupon: '',
  note: '',
  pay: kind === 'takeaway' ? 'cash' : 'later',
  toKitchen: true,
});

const KINDS = [
  { value: 'takeaway', label: 'Counter' },
  { value: 'phone_pickup', label: 'Phone · Pickup' },
  { value: 'phone_delivery', label: 'Phone · Delivery' },
] as const;

const PAY = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
  { value: 'later', label: 'Pay later' },
] as const;

export default function QuickBillPage() {
  const [menu, setMenu] = useState<MenuResponse | null>(null);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [d, setD] = useState<Draft>(emptyDraft());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [printAfterSave, setPrintAfterSave] = useState(true);
  /** Order shown in the print pop-up. */
  const [printing, setPrinting] = useState<{ id: string; print: boolean } | null>(null);
  const [saved, setSaved] = useState<{
    id: string;
    number: number;
    invoice: string | null;
    total: number;
  } | null>(null);
  const [held, setHeld] = useState<Held[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  const { store } = useStore();

  const loadMenu = useCallback(async () => {
    try {
      setMenu(await api.menu());
      setMenuError(null);
    } catch (e) {
      setMenuError(e instanceof ApiRequestError ? e.message : 'Could not load the menu.');
    }
  }, []);

  useEffect(() => {
    void loadMenu();
    setPrintAfterSave(localStorage.getItem(PRINT_KEY) !== 'off');
    try {
      setHeld(JSON.parse(localStorage.getItem(HELD_KEY) ?? '[]') as Held[]);
    } catch {
      setHeld([]);
    }
  }, [loadMenu]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const delivery = d.kind === 'phone_delivery';
  const fillName = useCallback((name: string) => setD((x) => ({ ...x, name })), []);

  // Live bill preview with the same calculator the API uses.
  const subtotal = d.lines.reduce((a, l) => a + l.unitPricePaise * l.quantity, 0);

  // Coupon: ask the API (same rules as saving), then preview the discount locally.
  const [couponCheck, setCouponCheck] = useState<CouponCheck | null>(null);
  const code = d.coupon.trim();
  useEffect(() => {
    if (!code) {
      setCouponCheck(null);
      return;
    }
    let alive = true;
    const t = setTimeout(() => {
      api.coupons.check(code, subtotal, d.phone.trim() || undefined).then(
        (r) => alive && setCouponCheck(r),
        () => alive && setCouponCheck(null),
      );
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [code, subtotal, d.phone]);
  const couponRule = couponCheck?.ok ? couponCheck.rule : null;
  const autoFee = store ? deliveryFeeFor(store.settings, subtotal) : 0;
  const feePaise = delivery
    ? d.feeTouched
      ? rupeesToPaise(Number(d.feeRupees) || 0)
      : autoFee
    : 0;
  const preview = useMemo(
    () =>
      priceOrder({
        lines: d.lines.map((l) => ({
          unitPricePaise: l.unitPricePaise,
          quantity: l.quantity,
          taxRateBps: l.taxRateBps,
        })),
        deliveryFee: delivery ? { amountPaise: feePaise } : undefined,
        roundToRupee: store?.settings.billing.roundToRupee ?? false,
        coupon: couponRule,
      }),
    [d.lines, delivery, feePaise, store, couponRule],
  );

  // Stable, so the dish picker (hundreds of tiles) doesn't redraw while typing in the bill.
  const add = useCallback(({ product, variant }: PickedSize) => {
    setSaved(null);
    setD((x) => {
      const i = x.lines.findIndex((l) => l.variantId === variant.id);
      if (i >= 0) {
        const lines = [...x.lines];
        lines[i] = { ...lines[i]!, quantity: lines[i]!.quantity + 1 };
        return { ...x, lines };
      }
      return {
        ...x,
        lines: [
          ...x.lines,
          {
            variantId: variant.id,
            name: product.name,
            size: variant.name === 'Regular' ? null : variant.name,
            unitPricePaise: variant.pricePaise,
            taxRateBps: product.taxRateBps,
            quantity: 1,
          },
        ],
      };
    });
  }, []);

  const changeQty = (variantId: string, delta: number) =>
    setD((x) => ({
      ...x,
      lines: x.lines
        .map((l) => (l.variantId === variantId ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0),
    }));

  const save = useCallback(async () => {
    if (!d.lines.length || saving) return;
    setSaving(true);
    setError(null);
    setErrors({});
    try {
      const o = await api.orders.create({
        channel: d.kind === 'takeaway' ? 'counter' : 'phone',
        fulfilment: delivery ? 'delivery' : 'pickup',
        customer: {
          ...(d.name.trim() ? { name: d.name.trim() } : {}),
          ...(d.phone.trim() ? { phone: d.phone.trim() } : {}),
        },
        ...(delivery
          ? {
              address: {
                line1: d.line1,
                area: d.area,
                ...(d.landmark.trim() ? { landmark: d.landmark.trim() } : {}),
              },
              deliveryFeePaise: feePaise,
            }
          : {}),
        items: d.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })),
        ...(d.coupon.trim() ? { couponCode: d.coupon.trim() } : {}),
        ...(d.note.trim() ? { note: d.note.trim() } : {}),
        ...(d.pay !== 'later' ? { payment: { mode: d.pay } } : {}),
        startPreparing: d.toKitchen,
      });
      setSaved({ id: o.id, number: o.number, invoice: o.invoiceNumber, total: o.totalPaise });
      setD(emptyDraft(d.kind));
      void loadMenu(); // stock changed
      // Print in a pop-up on this page (works after Ctrl+Enter too; no popup blocker).
      if (printAfterSave) setPrinting({ id: o.id, print: true });
      else searchRef.current?.focus();
    } catch (e) {
      if (
        e instanceof ApiRequestError &&
        e.code === 'validation_failed' &&
        Array.isArray(e.details)
      ) {
        setErrors(
          Object.fromEntries(
            (e.details as { path: string; message: string }[]).map((x) => [x.path, x.message]),
          ),
        );
        setError('Check the highlighted fields.');
      } else {
        setError(e instanceof ApiRequestError ? e.message : 'Could not save the bill. Try again.');
        if (e instanceof ApiRequestError && (e.code === 'sold_out' || e.code === 'out_of_stock'))
          void loadMenu();
      }
    } finally {
      setSaving(false);
    }
  }, [d, delivery, feePaise, loadMenu, saving, printAfterSave]);

  function hold() {
    if (!d.lines.length) return;
    const label =
      d.name.trim() ||
      d.phone.trim() ||
      `${d.lines.length} item${d.lines.length > 1 ? 's' : ''} · ${formatINR(preview.totalPaise)}`;
    const next = [
      { id: crypto.randomUUID(), at: new Date().toISOString(), label, draft: d },
      ...held,
    ].slice(0, 10);
    setHeld(next);
    localStorage.setItem(HELD_KEY, JSON.stringify(next));
    setD(emptyDraft(d.kind));
  }

  function resume(h: Held) {
    const rest = held.filter((x) => x.id !== h.id);
    if (d.lines.length) {
      if (!window.confirm('Replace the bill you are working on?')) return;
    }
    setHeld(rest);
    localStorage.setItem(HELD_KEY, JSON.stringify(rest));
    setD(h.draft);
    setSaved(null);
  }

  // Keyboard: "/" focuses search, Ctrl/Cmd+Enter saves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing =
        e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      if (e.key === '/' && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        void save();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save]);

  const inBill = useMemo(
    () => Object.fromEntries(d.lines.map((l) => [l.variantId, l.quantity])),
    [d.lines],
  );

  return (
    <>
      <PageHeader
        title="Quick bill"
        description="Counter and phone orders. Saved bills go straight to the Orders board."
        actions={
          held.length ? (
            <details className="relative">
              <summary className="flex h-9 cursor-pointer list-none items-center rounded-md border border-line bg-surface px-3.5 text-[13px] font-semibold hover:bg-sunken">
                Held bills ({held.length})
              </summary>
              <div className="absolute right-0 z-20 mt-1 w-72 rounded-lg border border-line bg-surface p-1 shadow-md">
                {held.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => resume(h)}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-[13px] hover:bg-sunken"
                  >
                    <span className="min-w-0 flex-1 truncate font-medium">{h.label}</span>
                    <span className="text-xs text-ink-muted">
                      {new Date(h.at).toLocaleTimeString('en-IN', {
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </span>
                  </button>
                ))}
              </div>
            </details>
          ) : null
        }
      />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        {menuError ? (
          <Card>
            <EmptyState
              title="Could not load the menu"
              description={menuError}
              action={<Button onClick={() => void loadMenu()}>Try again</Button>}
            />
          </Card>
        ) : menu ? (
          <DishPicker ref={searchRef} menu={menu} onPick={add} inBill={inBill} />
        ) : (
          <Card className="p-6 text-[13px] text-ink-muted">Loading the menu…</Card>
        )}

        <Card className="flex flex-col xl:sticky xl:top-20">
          <div className="border-b border-line-subtle p-4">
            <Segmented
              label="Order type"
              value={d.kind}
              onValueChange={(k) =>
                // Counter bills are paid on the spot; phone orders usually pay on delivery/pickup.
                setD((x) => ({ ...x, kind: k, pay: k === 'takeaway' ? 'cash' : 'later' }))
              }
              options={KINDS}
              className="flex [&>button]:flex-1 [&>button]:justify-center"
            />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Field label="Phone" error={errors['customer.phone']}>
                <Input
                  value={d.phone}
                  onChange={(e) => set('phone', e.target.value)}
                  inputMode="tel"
                  placeholder={delivery ? 'Required' : 'Optional'}
                />
              </Field>
              <Field label="Name" error={errors['customer.name']}>
                <Input
                  value={d.name}
                  onChange={(e) => set('name', e.target.value)}
                  placeholder="Optional"
                />
              </Field>
            </div>
            <CustomerHint
              phone={d.phone}
              name={d.name}
              delivery={delivery}
              line1={d.line1}
              onName={fillName}
              onAddress={(a) =>
                setD((x) => ({
                  ...x,
                  line1: a.line1,
                  area: a.area ?? '',
                  landmark: a.landmark ?? '',
                }))
              }
            />
            {delivery ? (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div className="col-span-2">
                  <Field
                    label="House / street"
                    error={errors['address.line1'] ?? errors['address']}
                  >
                    <Input
                      value={d.line1}
                      onChange={(e) => set('line1', e.target.value)}
                      placeholder="14, 2nd Cross"
                    />
                  </Field>
                </div>
                <Field label="Area" error={errors['address.area']}>
                  <Input
                    value={d.area}
                    onChange={(e) => set('area', e.target.value)}
                    placeholder="Kadri"
                  />
                </Field>
                <Field label="Landmark">
                  <Input
                    value={d.landmark}
                    onChange={(e) => set('landmark', e.target.value)}
                    placeholder="Optional"
                  />
                </Field>
              </div>
            ) : null}
          </div>

          <div className="max-h-[40vh] min-h-[120px] overflow-y-auto px-4 py-1">
            {d.lines.length === 0 ? (
              <p className="py-8 text-center text-[13px] text-ink-faint">Tap a dish to add it</p>
            ) : (
              <ul>
                {d.lines.map((l) => (
                  <li
                    key={l.variantId}
                    className="flex items-center gap-2 border-b border-line-subtle py-2.5 last:border-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium">{l.name}</p>
                      <p className="text-xs text-ink-muted tabular-nums">
                        {l.size ? `${l.size} · ` : ''}
                        {formatINR(l.unitPricePaise)}
                      </p>
                    </div>
                    <div className="flex items-center rounded-md border border-line">
                      <button
                        type="button"
                        className="grid size-7 place-items-center text-ink-soft hover:bg-sunken"
                        onClick={() => changeQty(l.variantId, -1)}
                        aria-label={`One less ${l.name}`}
                      >
                        {l.quantity === 1 ? (
                          <Trash2 className="size-3.5" />
                        ) : (
                          <Minus className="size-3.5" />
                        )}
                      </button>
                      <span className="w-6 text-center text-[13px] font-semibold tabular-nums">
                        {l.quantity}
                      </span>
                      <button
                        type="button"
                        className="grid size-7 place-items-center text-ink-soft hover:bg-sunken"
                        onClick={() => changeQty(l.variantId, 1)}
                        aria-label={`One more ${l.name}`}
                      >
                        <Plus className="size-3.5" />
                      </button>
                    </div>
                    <span className="w-16 text-right text-[13px] font-semibold tabular-nums">
                      {formatINR(l.unitPricePaise * l.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border-t border-line bg-raised p-4">
            <dl className="space-y-1 text-[13px] [&>div]:flex [&>div]:justify-between [&_dd]:tabular-nums [&_dt]:text-ink-soft">
              <div>
                <dt>Items</dt>
                <dd>{formatINR(preview.subtotalPaise)}</dd>
              </div>
              {preview.discountPaise > 0 ? (
                <div>
                  <dt>Coupon {preview.coupon?.code}</dt>
                  <dd className="text-success">− {formatINR(preview.discountPaise)}</dd>
                </div>
              ) : null}
              {delivery ? (
                <div className="items-center">
                  <dt>Delivery fee</dt>
                  <dd className="flex items-center gap-1">
                    ₹
                    <input
                      value={d.feeTouched ? d.feeRupees : String(autoFee / 100)}
                      onChange={(e) =>
                        setD((x) => ({ ...x, feeRupees: e.target.value, feeTouched: true }))
                      }
                      inputMode="decimal"
                      className="h-7 w-14 rounded-md border border-line bg-surface px-1.5 text-right outline-none focus:border-ink"
                      aria-label="Delivery fee in rupees"
                    />
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>GST included</dt>
                <dd>{formatINR(preview.taxPaise)}</dd>
              </div>
              {preview.roundOffPaise ? (
                <div>
                  <dt>Round off</dt>
                  <dd>
                    {preview.roundOffPaise > 0 ? '+' : '−'}
                    {formatINR(Math.abs(preview.roundOffPaise))}
                  </dd>
                </div>
              ) : null}
              <div className="pt-1.5 text-base font-bold">
                <dt className="!text-ink">Total</dt>
                <dd>{formatINR(preview.totalPaise)}</dd>
              </div>
            </dl>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <Input
                value={d.coupon}
                onChange={(e) => set('coupon', e.target.value.toUpperCase())}
                placeholder="Coupon code"
                aria-label="Coupon code"
              />
              <Input
                value={d.note}
                onChange={(e) => set('note', e.target.value)}
                placeholder="Note for kitchen"
                aria-label="Note"
              />
            </div>
            {code && couponCheck ? (
              <p
                className={cn(
                  'mt-1.5 text-xs',
                  couponCheck.ok ? 'text-success' : 'font-medium text-danger',
                )}
              >
                {couponCheck.ok
                  ? `${couponCheck.rule?.code}: ${couponCheck.message}`
                  : couponCheck.message}
              </p>
            ) : null}

            <Segmented
              label="Payment"
              value={d.pay}
              onValueChange={(v) => set('pay', v)}
              options={PAY}
              className="mt-3 flex [&>button]:flex-1 [&>button]:justify-center"
            />

            <label className="mt-3 flex items-center justify-between text-[13px]">
              <span>
                <span className="font-semibold">Send straight to kitchen</span>
                <span className="block text-xs text-ink-muted">
                  Off: the order waits in “New” to be accepted
                </span>
              </span>
              <Switch
                checked={d.toKitchen}
                onCheckedChange={(v) => set('toKitchen', v)}
                label="Send straight to kitchen"
              />
            </label>

            <label className="mt-2 flex items-center justify-between text-[13px]">
              <span>
                <span className="font-semibold">Print after saving</span>
                <span className="block text-xs text-ink-muted">
                  Kitchen ticket + bill on one slip, with a tear line
                </span>
              </span>
              <Switch
                checked={printAfterSave}
                onCheckedChange={(v) => {
                  setPrintAfterSave(v);
                  localStorage.setItem(PRINT_KEY, v ? 'on' : 'off');
                }}
                label="Print after saving"
              />
            </label>

            {error ? (
              <p role="alert" className="mt-3 text-[13px] font-medium text-danger">
                {error}
              </p>
            ) : null}
            {saved ? (
              <p
                className="mt-3 flex items-center gap-1.5 text-[13px] font-medium text-success"
                role="status"
              >
                <CheckCircle2 className="size-4" />
                Order #{saved.number} saved · {formatINR(saved.total)}
                {saved.invoice ? ` · ${saved.invoice}` : ''}
                <button
                  type="button"
                  onClick={() => setPrinting({ id: saved.id, print: false })}
                  className="ml-auto text-ink underline underline-offset-2"
                >
                  View
                </button>
                <button
                  type="button"
                  onClick={() => setPrinting({ id: saved.id, print: true })}
                  className="text-ink underline underline-offset-2"
                >
                  Print
                </button>
                <Link href="/orders" className="text-ink underline underline-offset-2">
                  Board
                </Link>
              </p>
            ) : null}

            <div className="mt-3 flex gap-2">
              <Button
                size="lg"
                onClick={hold}
                disabled={!d.lines.length || saving}
                className="flex-1"
              >
                Hold
              </Button>
              <Button
                size="lg"
                variant="primary"
                className={cn('flex-[2]')}
                onClick={() => void save()}
                loading={saving}
                disabled={!d.lines.length}
              >
                Save bill{' '}
                <Kbd className="hidden border-white/30 bg-transparent text-white sm:inline-grid">
                  Ctrl ↵
                </Kbd>
              </Button>
            </div>
          </div>
        </Card>
      </div>
      <PrintDialog
        orderId={printing?.id ?? null}
        print={printing?.print ?? true}
        onClose={() => {
          setPrinting(null);
          searchRef.current?.focus();
        }}
      />
    </>
  );
}
