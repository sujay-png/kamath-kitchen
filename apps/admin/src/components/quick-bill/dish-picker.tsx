'use client';

import { forwardRef, memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { formatINR, type MenuProduct, type MenuResponse, type MenuVariant } from '@kfe/shared';
import { Button, Input, Kbd, cn } from '@kfe/ui';

export type PickedSize = { product: MenuProduct; variant: MenuVariant };

const selling = (v: MenuVariant) => v.isAvailable && v.stockQty !== 0;
/** Photos only on search results, and only the first few: keeps the full grid light. */
const PHOTOS_WHEN_SEARCHING = 24;

type Dish = MenuProduct & {
  cats: string[];
  search: string;
  out: boolean;
  priceText: string;
  lowLeft: number | null;
};

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true });

function prepare(menu: MenuResponse): Dish[] {
  const seen = new Map<string, Dish>();
  const add = (p: MenuProduct, cat: string | null) => {
    if (p.status !== 'active') return;
    let row = seen.get(p.id);
    if (!row) {
      const sizes = p.variants.filter(selling);
      const one = p.variants.length === 1 ? p.variants[0]! : null;
      row = {
        ...p,
        cats: [],
        search: p.name.toLowerCase(),
        out: sizes.length === 0,
        priceText:
          p.variants.length > 1 && sizes.length
            ? `${p.variants.length} sizes · from ${formatINR(Math.min(...sizes.map((v) => v.pricePaise)))}`
            : formatINR(p.variants[0]?.pricePaise ?? 0),
        lowLeft:
          one && one.stockQty !== null && one.stockQty <= one.lowStockThreshold
            ? one.stockQty
            : null,
      };
      seen.set(p.id, row);
    }
    if (cat) row.cats.push(cat);
  };
  for (const c of menu.categories) for (const p of c.products) add(p, c.id);
  for (const p of menu.uncategorized) add(p, null);
  return [...seen.values()].sort(byName);
}

/** Search + category chips + dish tiles. Multi-size dishes ask for the size inline. */
export const DishPicker = memo(
  forwardRef<
    HTMLInputElement,
    { menu: MenuResponse; onPick: (p: PickedSize) => void; inBill: Record<string, number> }
  >(function DishPicker({ menu, onPick, inBill }, searchRef) {
    const [q, setQ] = useState('');
    const [cat, setCat] = useState<string>('all');
    const [choosing, setChoosing] = useState<MenuProduct | null>(null);

    const dishes = useMemo(() => prepare(menu), [menu]);
    const chips = useMemo(
      () => [{ id: 'all', name: 'All' }, ...menu.categories.filter((c) => c.products.length)],
      [menu],
    );

    // The box updates at once; the grid follows when React has a moment.
    const term = useDeferredValue(q.trim().toLowerCase());
    const shown = useMemo(
      () =>
        dishes.filter((p) =>
          term ? p.search.includes(term) : cat === 'all' || p.cats.includes(cat),
        ),
      [dishes, term, cat],
    );

    // Stable, so tiles that didn't change don't redraw.
    const pick = useCallback(
      (p: MenuProduct) => {
        const sizes = p.variants.filter(selling);
        if (sizes.length === 0) return;
        if (p.variants.length === 1) onPick({ product: p, variant: p.variants[0]! });
        else setChoosing(p);
      },
      [onPick],
    );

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
            if (e.key === 'Enter') {
              // Match on what is typed now, even if the grid hasn't caught up yet.
              const now = q.trim().toLowerCase();
              const first = now ? dishes.find((p) => p.search.includes(now)) : shown[0];
              if (first) {
                e.preventDefault();
                pick(first);
                setQ('');
              }
            }
            if (e.key === 'Escape') setQ('');
          }}
          aria-label="Search dishes"
          wrapperClassName="h-10"
        />

        <div className="mt-3 flex flex-wrap gap-1.5">
          {chips.map((c) => (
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
          ))}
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
          {shown.map((p, i) => (
            <DishTile
              key={p.id}
              dish={p}
              qty={p.variants.reduce((a, v) => a + (inBill[v.id] ?? 0), 0)}
              photo={term && i < PHOTOS_WHEN_SEARCHING ? (p.images[0] ?? null) : null}
              onPick={pick}
            />
          ))}
          {shown.length === 0 ? (
            <p className="col-span-full py-6 text-center text-[13px] text-ink-muted">
              No dish matches “{q}”.
            </p>
          ) : null}
        </div>
      </div>
    );
  }),
);

/** One tile; redraws only when its own count, photo or data changes. */
const DishTile = memo(function DishTile({
  dish: p,
  qty,
  photo,
  onPick,
}: {
  dish: Dish;
  qty: number;
  photo: string | null;
  onPick: (p: MenuProduct) => void;
}) {
  return (
    <button
      type="button"
      disabled={p.out}
      onClick={() => onPick(p)}
      className={cn(
        // Off-screen tiles skip layout and paint until scrolled to.
        'relative flex min-h-[76px] flex-col items-start rounded-lg border bg-surface p-2.5 text-left transition-colors [contain-intrinsic-size:auto_76px] [content-visibility:auto]',
        p.out ? 'cursor-not-allowed border-line opacity-50' : 'border-line hover:border-ink',
        qty > 0 && 'border-ink',
      )}
    >
      <span className="flex w-full items-start gap-2 text-[13px] leading-snug font-semibold">
        {photo ? (
          <img
            src={photo}
            alt=""
            loading="lazy"
            decoding="async"
            className="size-10 shrink-0 rounded-md border border-line object-cover"
          />
        ) : null}
        <span className={cn('line-clamp-2', qty > 0 && 'pr-6')}>{p.name}</span>
      </span>
      <span className="mt-auto pt-1.5 text-xs text-ink-muted tabular-nums">
        {p.out ? 'Sold out' : p.priceText}
        {p.lowLeft !== null && !p.out ? (
          <span className="font-semibold text-warning"> · {p.lowLeft} left</span>
        ) : null}
      </span>
      {qty > 0 ? (
        <span className="absolute top-2 right-2 grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 text-[11px] font-bold text-white">
          {qty}
        </span>
      ) : null}
    </button>
  );
});
