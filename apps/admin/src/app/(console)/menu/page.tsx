'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil, Plus, Search } from 'lucide-react';
import { ApiRequestError } from '@kfe/api-client';
import { formatINR, type MenuProduct, type MenuResponse, type MenuVariant } from '@kfe/shared';
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  Input,
  PageHeader,
  Segmented,
  Switch,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  cn,
} from '@kfe/ui';
import { DishDrawer } from '@/components/menu/dish-drawer';
import { useStaff } from '@/components/staff-provider';
import { api } from '@/lib/api';

type Filter = 'all' | 'available' | 'soldout' | 'hidden';
type Row = MenuProduct & { categoryNames: string[] };

const errText = (e: unknown) =>
  e instanceof ApiRequestError ? e.message : 'Something went wrong.';

export default function MenuPage() {
  const { me } = useStaff();
  const canEdit = me.role === 'owner' || me.role === 'manager';
  const [menu, setMenu] = useState<MenuResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cat, setCat] = useState<string>('all');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<MenuProduct | 'new' | null>(null);

  const load = useCallback(async () => {
    try {
      setMenu(await api.menu({ includeHidden: true }));
      setError(null);
    } catch (e) {
      setError(errText(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Flatten categories → unique dishes with their category names.
  const rows: Row[] = useMemo(() => {
    if (!menu) return [];
    const byId = new Map<string, Row>();
    for (const c of menu.categories) {
      for (const p of c.products) {
        const r = byId.get(p.id) ?? { ...p, categoryNames: [] };
        r.categoryNames.push(c.name);
        byId.set(p.id, r);
      }
    }
    for (const p of menu.uncategorized) byId.set(p.id, { ...p, categoryNames: [] });
    // A–Z by name (client request), so new dishes land in place too.
    return [...byId.values()].sort((a, b) =>
      a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true }),
    );
  }, [menu]);

  const visible = rows.filter((r) => {
    if (cat === 'none' ? r.categoryIds.length > 0 : cat !== 'all' && !r.categoryIds.includes(cat))
      return false;
    if (q && !r.name.toLowerCase().includes(q.trim().toLowerCase())) return false;
    if (filter === 'hidden') return r.status === 'hidden';
    if (filter === 'available') return r.status === 'active' && r.variants.some(isSelling);
    if (filter === 'soldout') return r.variants.some((v) => !isSelling(v));
    return true;
  });

  // Optimistic size switch with rollback.
  async function toggleSize(productId: string, size: MenuVariant, on: boolean) {
    const apply = (val: boolean) =>
      setMenu((m) => (m ? mapVariant(m, productId, size.id, { isAvailable: val }) : m));
    apply(on);
    try {
      await api.sizes.patch(size.id, { isAvailable: on });
    } catch (e) {
      apply(!on);
      setNotice(errText(e));
    }
  }

  async function addCategory() {
    const name = window.prompt('New category name');
    if (!name?.trim()) return;
    try {
      await api.categories.create({ name: name.trim() });
      await load();
    } catch (e) {
      setNotice(errText(e));
    }
  }

  async function renameCategory(id: string, current: string) {
    const name = window.prompt('Rename category', current);
    if (!name?.trim() || name.trim() === current) return;
    try {
      await api.categories.update(id, { name: name.trim() });
      await load();
    } catch (e) {
      setNotice(errText(e));
    }
  }

  async function toggleCategory(id: string, isVisible: boolean) {
    try {
      await api.categories.update(id, { isVisible });
      await load();
    } catch (e) {
      setNotice(errText(e));
    }
  }

  async function moveCategory(index: number, dir: -1 | 1) {
    if (!menu) return;
    const ids = menu.categories.map((c) => c.id);
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j]!, ids[index]!];
    setMenu({ ...menu, categories: ids.map((id) => menu.categories.find((c) => c.id === id)!) });
    try {
      await api.categories.reorder(ids);
    } catch (e) {
      setNotice(errText(e));
      await load();
    }
  }

  if (error) {
    return (
      <>
        <PageHeader title="Menu" />
        <Card>
          <EmptyState
            title="Could not load the menu"
            description={error}
            action={<Button onClick={() => void load()}>Try again</Button>}
          />
        </Card>
      </>
    );
  }

  const soldOutCount = rows.filter((r) => r.variants.some((v) => !isSelling(v))).length;

  return (
    <>
      <PageHeader
        title="Menu"
        description="One dish, many sizes — weights and portions live under each dish."
        actions={
          canEdit ? (
            <Button variant="dark" onClick={() => setEditing('new')}>
              <Plus /> Add dish
            </Button>
          ) : null
        }
      />

      {notice ? (
        <div
          role="alert"
          className="mb-4 flex items-center gap-3 rounded-lg border border-line bg-surface px-4 py-2.5 text-[13px]"
        >
          <span className="font-medium text-danger">{notice}</span>
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setNotice(null)}>
            Dismiss
          </Button>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
        {/* Categories */}
        <Card className="self-start p-1.5">
          <CatButton
            active={cat === 'all'}
            onClick={() => setCat('all')}
            label="All dishes"
            count={rows.length}
          />
          {menu?.categories.map((c, i) => (
            <div key={c.id} className="group relative">
              <CatButton
                active={cat === c.id}
                onClick={() => setCat(c.id)}
                label={c.name}
                count={c.products.length}
                muted={!c.isVisible}
              />
              {canEdit ? (
                <div className="absolute top-1/2 right-1 hidden -translate-y-1/2 items-center gap-0.5 rounded-md bg-surface group-hover:flex group-focus-within:flex">
                  <MiniBtn label="Move up" onClick={() => void moveCategory(i, -1)}>
                    <ArrowUp />
                  </MiniBtn>
                  <MiniBtn label="Move down" onClick={() => void moveCategory(i, 1)}>
                    <ArrowDown />
                  </MiniBtn>
                  <MiniBtn
                    label={c.isVisible ? 'Hide on website' : 'Show on website'}
                    onClick={() => void toggleCategory(c.id, !c.isVisible)}
                  >
                    {c.isVisible ? <Eye /> : <EyeOff />}
                  </MiniBtn>
                  <MiniBtn label="Rename" onClick={() => void renameCategory(c.id, c.name)}>
                    <Pencil />
                  </MiniBtn>
                </div>
              ) : null}
            </div>
          ))}
          {menu && menu.uncategorized.length > 0 ? (
            <CatButton
              active={cat === 'none'}
              onClick={() => setCat('none')}
              label="No category"
              count={menu.uncategorized.length}
            />
          ) : null}
          {canEdit ? (
            <button
              type="button"
              onClick={() => void addCategory()}
              className="mt-1 flex h-9 w-full items-center gap-2 rounded-md px-2.5 text-[13px] font-medium text-ink-muted hover:bg-sunken hover:text-ink"
            >
              <Plus className="size-4" /> Add category
            </button>
          ) : null}
        </Card>

        {/* Dishes */}
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Input
              leading={<Search />}
              placeholder="Search dishes"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              wrapperClassName="w-full sm:w-64"
              aria-label="Search dishes"
            />
            <Segmented
              label="Filter dishes"
              value={filter}
              onValueChange={setFilter}
              options={[
                { value: 'all', label: 'All' },
                { value: 'available', label: 'Available' },
                { value: 'soldout', label: `Sold out${soldOutCount ? ` · ${soldOutCount}` : ''}` },
                { value: 'hidden', label: 'Hidden' },
              ]}
            />
          </div>

          {!menu ? (
            <Card className="p-6 text-[13px] text-ink-muted">Loading the menu…</Card>
          ) : visible.length === 0 ? (
            <Card>
              <EmptyState
                title={rows.length ? 'No dishes match' : 'No dishes yet'}
                description={
                  rows.length
                    ? 'Try another filter or search.'
                    : 'Add your first dish to start taking orders.'
                }
              />
            </Card>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Dish</TH>
                  <TH className="w-0">Available</TH>
                  <TH>Size</TH>
                  <TH align="right">Price</TH>
                  <TH>Stock today</TH>
                  <TH className="w-0" />
                </TR>
              </THead>
              <TBody>
                {visible.map((r) => (
                  <TR key={r.id}>
                    <TD className="align-top">
                      <div className="flex items-start gap-3">
                        {r.images[0] ? (
                          <img
                            src={r.images[0]}
                            alt=""
                            loading="lazy"
                            className="size-10 shrink-0 rounded-md border border-line object-cover"
                          />
                        ) : (
                          <span
                            aria-hidden
                            className="size-10 shrink-0 rounded-md border border-dashed border-line"
                          />
                        )}
                        <div>
                          <p className="font-semibold">{r.name}</p>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            {r.categoryNames.join(', ') || 'No category'}
                            {r.isBestseller ? (
                              <span className="text-ink-soft"> · Bestseller</span>
                            ) : null}
                            {r.status === 'hidden' ? (
                              <span className="text-warning"> · Hidden from website</span>
                            ) : null}
                            {r.images.length ? null : (
                              <span className="text-ink-soft"> · No photo</span>
                            )}
                          </p>
                        </div>
                      </div>
                    </TD>
                    {/* One line per size; every column uses the same row height so they line up. */}
                    <TD className="align-top">
                      <SizeCells r={r}>
                        {(v) => (
                          <Switch
                            checked={v.isAvailable}
                            onCheckedChange={(on) => void toggleSize(r.id, v, on)}
                            label={`${r.name} ${v.name} available`}
                          />
                        )}
                      </SizeCells>
                    </TD>
                    <TD className="align-top">
                      <SizeCells r={r}>
                        {(v) => <span className="text-[13px] text-ink-soft">{v.name}</span>}
                      </SizeCells>
                    </TD>
                    <TD align="right" className="align-top">
                      <SizeCells r={r} className="items-end">
                        {(v) => (
                          <span className="text-[13px] font-semibold">
                            {formatINR(v.pricePaise)}
                          </span>
                        )}
                      </SizeCells>
                    </TD>
                    <TD className="align-top">
                      <SizeCells r={r}>{(v) => <StockText v={v} />}</SizeCells>
                    </TD>
                    <TD className="align-top">
                      {canEdit ? (
                        <IconButton label={`Edit ${r.name}`} onClick={() => setEditing(r)}>
                          <Pencil />
                        </IconButton>
                      ) : null}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </div>
      </div>

      {canEdit && menu ? (
        <DishDrawer
          dish={editing}
          categories={menu.categories.map((c) => ({ id: c.id, name: c.name }))}
          defaultCategoryId={cat !== 'all' && cat !== 'none' ? cat : undefined}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await load();
          }}
        />
      ) : null}
    </>
  );
}

const isSelling = (v: MenuVariant) => v.isAvailable && v.stockQty !== 0;

function StockText({ v }: { v: MenuVariant }) {
  if (!v.isAvailable) return <span className="text-xs font-semibold text-danger">Sold out</span>;
  if (v.stockQty === null) return <span className="text-xs text-ink-faint">Not tracked</span>;
  if (v.stockQty === 0) return <span className="text-xs font-semibold text-danger">0 left</span>;
  const low = v.stockQty <= v.lowStockThreshold;
  return (
    <span
      className={cn('text-xs tabular-nums', low ? 'font-semibold text-warning' : 'text-ink-muted')}
    >
      {v.stockQty} left
    </span>
  );
}

function CatButton(props: {
  active: boolean;
  onClick: () => void;
  label: string;
  count: number;
  muted?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className={cn(
        'flex h-9 w-full items-center gap-2 rounded-md px-2.5 text-left text-[13.5px] font-medium text-ink-soft hover:bg-sunken',
        props.active && 'bg-sunken font-semibold text-ink',
        props.muted && 'text-ink-faint',
      )}
    >
      <span className="truncate">{props.label}</span>
      <span className="ml-auto text-xs text-ink-faint tabular-nums">{props.count}</span>
    </button>
  );
}

function MiniBtn({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-6 place-items-center rounded text-ink-muted hover:bg-sunken hover:text-ink [&_svg]:size-3.5"
    >
      {children}
    </button>
  );
}

function mapVariant(
  m: MenuResponse,
  productId: string,
  variantId: string,
  patch: Partial<MenuVariant>,
): MenuResponse {
  const fix = (p: MenuProduct): MenuProduct =>
    p.id !== productId
      ? p
      : { ...p, variants: p.variants.map((v) => (v.id === variantId ? { ...v, ...patch } : v)) };
  return {
    categories: m.categories.map((c) => ({ ...c, products: c.products.map(fix) })),
    uncategorized: m.uncategorized.map(fix),
  };
}

function SizeCells({
  r,
  children,
  className,
}: {
  r: MenuProduct;
  children: (v: MenuProduct['variants'][number]) => ReactNode;
  className?: string;
}) {
  return (
    <ul className={cn('flex flex-col', className)}>
      {r.variants.map((v) => (
        <li key={v.id} className="flex h-7 items-center">
          {children(v)}
        </li>
      ))}
    </ul>
  );
}
