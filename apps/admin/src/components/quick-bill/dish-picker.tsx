'use client';

import { forwardRef, useMemo, useState } from 'react';
import { Search, Star, X } from 'lucide-react';
import { formatINR, type MenuProduct, type MenuResponse, type MenuVariant } from '@kfe/shared';
import { Button, Input, Kbd, cn } from '@kfe/ui';

export type PickedSize = { product: MenuProduct; variant: MenuVariant };

const selling = (v: MenuVariant) => v.isAvailable && v.stockQty !== 0;

/** Search + category chips + dish tiles. Multi-size dishes ask for the size inline. */
export const DishPicker = forwardRef<
  HTMLInputElement,
  { menu: MenuResponse; onPick: (p: PickedSize) => void; inBill: Record<string, number> }
>(function DishPicker({ menu, onPick, inBill }, searchRef) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string>('all');
  const [choosing, setChoosing] = useState<MenuProduct | null>(null);

  const products = useMemo(() => {
    const seen = new Map<string, MenuProduct & { cats: string[] }>();
    for (const c of menu.categories)
      for (const p of c.products) {
        if (p.status !== 'active') continue;
        const row = seen.get(p.id) ?? { ...p, cats: [] };
        row.cats.push(c.id);
        seen.set(p.id, row);
      }
    for (const p of menu.uncategorized)
      if (p.status === 'active') seen.set(p.id, { ...p, cats: [] });
    return [...seen.values()];
  }, [menu]);

  const term = q.trim().toLowerCase();
  const shown = products.filter((p) =>
    term ? p.name.toLowerCase().includes(term) : cat === 'all' || p.cats.includes(cat),
  );

  function pick(p: MenuProduct) {
    const sizes = p.variants.filter(selling);
    if (sizes.length === 0) return;
    if (p.variants.length === 1) onPick({ product: p, variant: p.variants[0]! });
    else setChoosing(p);
  }

  return (
    <div className="min-w-0">
      <Input
        ref={searchRef}
        leading={<Search />}
        trailing={<Kbd>/</Kbd>}
        placeholder="Search dish — Enter adds the first match"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && shown[0]) {
            e.preventDefault();
            pick(shown[0]);
            setQ('');
          }
          if (e.key === 'Escape') setQ('');
        }}
        aria-label="Search dishes"
        wrapperClassName="h-10"
      />

      <div className="mt-3 flex flex-wrap gap-1.5">
        {[{ id: 'all', name: 'All' }, ...menu.categories.filter((c) => c.products.length)].map(
          (c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setCat(c.id);
                setQ('');
              }}
              className={cn(
                'h-8 rounded-md border px-3 text-[12.5px] font-medium',
                cat === c.id && !term
                  ? 'border-ink bg-ink text-white'
                  : 'border-line bg-surface text-ink-soft hover:bg-sunken',
              )}
            >
              {c.name}
            </button>
          ),
        )}
      </div>

      {choosing ? (
        <div
          className="mt-3 rounded-lg border border-ink bg-surface p-3"
          role="dialog"
          aria-label={`Pick a size of ${choosing.name}`}
        >
          <div className="mb-2 flex items-center gap-2">
            <p className="text-[13px] font-semibold">{choosing.name} — pick a size</p>
            <button
              type="button"
              className="ml-auto grid size-7 place-items-center rounded text-ink-muted hover:bg-sunken"
              onClick={() => setChoosing(null)}
              aria-label="Close size picker"
            >
              <X className="size-4" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {choosing.variants.map((v, i) => (
              <Button
                key={v.id}
                autoFocus={i === 0}
                disabled={!selling(v)}
                onClick={() => {
                  onPick({ product: choosing, variant: v });
                  setChoosing(null);
                }}
              >
                {v.name} · {formatINR(v.pricePaise)}
                {!selling(v) ? <span className="text-danger"> sold out</span> : null}
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">
        {shown.map((p) => {
          const sizes = p.variants.filter(selling);
          const out = sizes.length === 0;
          const qty = p.variants.reduce((a, v) => a + (inBill[v.id] ?? 0), 0);
          const low =
            p.variants.length === 1 &&
            p.variants[0]!.stockQty !== null &&
            p.variants[0]!.stockQty <= p.variants[0]!.lowStockThreshold;
          return (
            <button
              key={p.id}
              type="button"
              disabled={out}
              onClick={() => pick(p)}
              className={cn(
                'relative flex min-h-[76px] flex-col items-start rounded-lg border bg-surface p-2.5 text-left transition-colors',
                out ? 'cursor-not-allowed border-line opacity-50' : 'border-line hover:border-ink',
                qty > 0 && 'border-ink',
              )}
            >
              <span className="flex w-full items-start gap-1 text-[13px] leading-snug font-semibold">
                <span className="line-clamp-2">{p.name}</span>
                {p.isBestseller ? (
                  <Star className="mt-0.5 size-3 shrink-0 fill-amber-500 text-amber-500" />
                ) : null}
              </span>
              <span className="mt-auto pt-1.5 text-xs text-ink-muted tabular-nums">
                {out
                  ? 'Sold out'
                  : p.variants.length > 1
                    ? `${p.variants.length} sizes · from ${formatINR(Math.min(...sizes.map((v) => v.pricePaise)))}`
                    : formatINR(p.variants[0]!.pricePaise)}
                {low && !out ? (
                  <span className="font-semibold text-warning">
                    {' '}
                    · {p.variants[0]!.stockQty} left
                  </span>
                ) : null}
              </span>
              {qty > 0 ? (
                <span className="absolute top-2 right-2 grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 text-[11px] font-bold text-white">
                  {qty}
                </span>
              ) : null}
            </button>
          );
        })}
        {shown.length === 0 ? (
          <p className="col-span-full py-6 text-center text-[13px] text-ink-muted">
            No dish matches “{q}”.
          </p>
        ) : null}
      </div>
    </div>
  );
});
