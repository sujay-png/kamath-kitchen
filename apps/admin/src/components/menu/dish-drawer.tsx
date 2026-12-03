'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { ApiRequestError } from '@kfe/api-client';
import { rupeesToPaise, type DishInput, type MenuProduct } from '@kfe/shared';
import { Button, Drawer, DrawerSection, IconButton, Input, Segmented, Switch, cn } from '@kfe/ui';
import { Field } from '@/components/field-label';
import { api } from '@/lib/api';
import { DishPhotos } from './dish-photos';

type SizeDraft = {
  key: string;
  id?: string;
  name: string;
  price: string;
  stock: string;
  isAvailable: boolean;
};

const GST = [
  { value: 500, label: '5%' },
  { value: 0, label: '0%' },
  { value: 1200, label: '12%' },
  { value: 1800, label: '18%' },
] as const;

let seq = 0;
const newKey = () => `n${++seq}`;
const rupees = (paise: number) => (paise / 100).toString();

export function DishDrawer({
  dish,
  categories,
  defaultCategoryId,
  onClose,
  onSaved,
}: {
  dish: MenuProduct | 'new' | null;
  categories: { id: string; name: string }[];
  defaultCategoryId?: string | undefined;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const isNew = dish === 'new';
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [bestseller, setBestseller] = useState(false);
  const [status, setStatus] = useState<'active' | 'hidden'>('active');
  const [tax, setTax] = useState<number>(500);
  const [hsn, setHsn] = useState('');
  const [sizes, setSizes] = useState<SizeDraft[]>([]);
  const [photos, setPhotos] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!dish) return;
    setErrors({});
    setFormError(null);
    if (dish === 'new') {
      setName('');
      setDescription('');
      setCategoryIds(defaultCategoryId ? [defaultCategoryId] : []);
      setBestseller(false);
      setStatus('active');
      setTax(500);
      setHsn('996331');
      setPhotos([]);
      setSizes([{ key: newKey(), name: 'Regular', price: '', stock: '', isAvailable: true }]);
    } else {
      setName(dish.name);
      setDescription(dish.description ?? '');
      setCategoryIds(dish.categoryIds);
      setBestseller(dish.isBestseller);
      setStatus(dish.status === 'hidden' ? 'hidden' : 'active');
      setTax(dish.taxRateBps);
      setHsn(dish.hsnCode ?? '');
      setPhotos(dish.images);
      setSizes(
        dish.variants.map((v) => ({
          key: v.id,
          id: v.id,
          name: v.name,
          price: rupees(v.pricePaise),
          stock: v.stockQty === null ? '' : String(v.stockQty),
          isAvailable: v.isAvailable,
        })),
      );
    }
  }, [dish, defaultCategoryId]);

  const setSize = (key: string, patch: Partial<SizeDraft>) =>
    setSizes((list) => list.map((s) => (s.key === key ? { ...s, ...patch } : s)));

  function build(): DishInput | null {
    const errs: Record<string, string> = {};
    const variants = sizes.map((s, i) => {
      const price = Number(s.price);
      if (s.price.trim() === '' || !Number.isFinite(price) || price < 0) {
        errs[`variants.${i}.pricePaise`] = 'Enter a price';
      } else if (
        Math.round(price * 100) !== price * 100 &&
        Math.abs(Math.round(price * 100) - price * 100) > 1e-6
      ) {
        errs[`variants.${i}.pricePaise`] = 'Use at most 2 decimals';
      }
      const stock = s.stock.trim() === '' ? null : Number(s.stock);
      if (stock !== null && (!Number.isInteger(stock) || stock < 0))
        errs[`variants.${i}.stockQty`] = 'Whole number';
      return {
        ...(s.id ? { id: s.id } : {}),
        name: s.name,
        pricePaise: rupeesToPaise(price || 0),
        stockQty: stock,
        isAvailable: s.isAvailable,
      };
    });
    setErrors(errs);
    if (Object.keys(errs).length) return null;
    return {
      name,
      description: description.trim() || null,
      categoryIds,
      isBestseller: bestseller,
      status,
      taxRateBps: tax,
      hsnCode: hsn.trim() || null,
      images: photos,
      variants,
    };
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const body = build();
    if (!body || !dish) return;
    setBusy(true);
    setFormError(null);
    try {
      if (dish === 'new') await api.dishes.create(body);
      else await api.dishes.update(dish.id, body);
      await onSaved();
    } catch (err) {
      if (
        err instanceof ApiRequestError &&
        err.code === 'validation_failed' &&
        Array.isArray(err.details)
      ) {
        setErrors(
          Object.fromEntries(
            (err.details as { path: string; message: string }[]).map((d) => [d.path, d.message]),
          ),
        );
      } else {
        setFormError(err instanceof ApiRequestError ? err.message : 'Could not save. Try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function archive() {
    if (!dish || dish === 'new') return;
    if (!window.confirm(`Remove “${dish.name}” from the menu? Past orders keep it.`)) return;
    const body = build();
    if (!body) return;
    setBusy(true);
    try {
      await api.dishes.update(dish.id, { ...body, status: 'archived' });
      await onSaved();
    } catch (err) {
      setFormError(err instanceof ApiRequestError ? err.message : 'Could not remove. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open={dish !== null}
      onClose={onClose}
      title={isNew ? 'Add dish' : 'Edit dish'}
      description={isNew ? 'Add sizes like 250 g / 500 g / 1 kg, or Half / Full.' : undefined}
      width={500}
      footer={
        <>
          {!isNew ? (
            <Button variant="danger" onClick={() => void archive()} disabled={busy}>
              Remove dish
            </Button>
          ) : null}
          <Button className="ml-auto" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="dark" type="submit" form="dish-form" loading={busy}>
            {isNew ? 'Add dish' : 'Save changes'}
          </Button>
        </>
      }
    >
      <form id="dish-form" onSubmit={save} noValidate>
        <DrawerSection title="Dish">
          <div className="flex flex-col gap-3.5">
            <Field label="Name" error={errors['name']}>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Neer Dosa"
              />
            </Field>
            <Field
              label="Description"
              hint="Shown on the website under the name"
              error={errors['description']}
            >
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                className="w-full resize-y rounded-md border border-line bg-surface px-3 py-2 text-[13.5px] outline-none placeholder:text-ink-faint focus:border-ink"
                placeholder="What's in it, how it's served"
              />
            </Field>
            <Field label="Categories" error={errors['categoryIds']}>
              <div className="flex flex-wrap gap-1.5">
                {categories.map((c) => {
                  const on = categoryIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        setCategoryIds((ids) =>
                          on ? ids.filter((x) => x !== c.id) : [...ids, c.id],
                        )
                      }
                      className={cn(
                        'h-8 rounded-md border px-2.5 text-[12.5px] font-medium',
                        on
                          ? 'border-ink bg-ink text-white'
                          : 'border-line text-ink-soft hover:bg-sunken',
                      )}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </Field>
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold">Bestseller</span>
              <Switch checked={bestseller} onCheckedChange={setBestseller} label="Bestseller" />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold">On the website</span>
              <Segmented
                label="Visibility"
                value={status}
                onValueChange={setStatus}
                options={[
                  { value: 'active', label: 'Shown' },
                  { value: 'hidden', label: 'Hidden' },
                ]}
              />
            </div>
          </div>
        </DrawerSection>

        <DrawerSection
          title="Photos"
          action={errors['images'] ? <span className="text-danger">{errors['images']}</span> : null}
        >
          <DishPhotos
            productId={dish && dish !== 'new' ? dish.id : null}
            photos={photos}
            onChange={setPhotos}
          />
        </DrawerSection>

        <DrawerSection
          title="Sizes & prices"
          action={
            errors['variants'] ? <span className="text-danger">{errors['variants']}</span> : null
          }
        >
          <div className="mb-1.5 grid grid-cols-[1fr_92px_72px_34px_28px] gap-2 px-0.5 text-[11.5px] font-semibold text-ink-muted">
            <span>Size</span>
            <span>Price (₹)</span>
            <span>Stock</span>
            <span title="Available">On</span>
            <span />
          </div>
          <div className="flex flex-col gap-2">
            {sizes.map((s, i) => (
              <div key={s.key}>
                <div className="grid grid-cols-[1fr_92px_72px_34px_28px] items-center gap-2">
                  <Input
                    value={s.name}
                    onChange={(e) => setSize(s.key, { name: e.target.value })}
                    placeholder="1 kg"
                    aria-label={`Size ${i + 1} name`}
                  />
                  <Input
                    value={s.price}
                    inputMode="decimal"
                    onChange={(e) => setSize(s.key, { price: e.target.value })}
                    placeholder="0"
                    aria-label={`Size ${i + 1} price in rupees`}
                  />
                  <Input
                    value={s.stock}
                    inputMode="numeric"
                    onChange={(e) => setSize(s.key, { stock: e.target.value })}
                    placeholder="—"
                    aria-label={`Size ${i + 1} stock`}
                  />
                  <Switch
                    checked={s.isAvailable}
                    onCheckedChange={(v) => setSize(s.key, { isAvailable: v })}
                    label={`Size ${i + 1} available`}
                  />
                  <IconButton
                    label={`Remove size ${i + 1}`}
                    className="size-7"
                    disabled={sizes.length === 1}
                    onClick={() => setSizes((list) => list.filter((x) => x.key !== s.key))}
                  >
                    <Trash2 />
                  </IconButton>
                </div>
                {['name', 'pricePaise', 'stockQty'].map((f) =>
                  errors[`variants.${i}.${f}`] ? (
                    <p key={f} className="mt-1 text-xs font-medium text-danger">
                      {errors[`variants.${i}.${f}`]}
                    </p>
                  ) : null,
                )}
              </div>
            ))}
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="mt-2"
            onClick={() =>
              setSizes((l) => [
                ...l,
                { key: newKey(), name: '', price: '', stock: '', isAvailable: true },
              ])
            }
          >
            <Plus /> Add size
          </Button>
          <p className="mt-1 text-xs text-ink-muted">Leave stock empty if you don't count it.</p>
        </DrawerSection>

        <DrawerSection title="Tax">
          <div className="grid grid-cols-2 gap-3">
            <Field label="GST" error={errors['taxRateBps']}>
              <select
                value={tax}
                onChange={(e) => setTax(Number(e.target.value))}
                className="h-9 rounded-md border border-line bg-surface px-2.5 text-[13.5px] outline-none focus:border-ink"
              >
                {GST.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="HSN / SAC code" error={errors['hsnCode']}>
              <Input value={hsn} onChange={(e) => setHsn(e.target.value)} placeholder="996331" />
            </Field>
          </div>
          <p className="mt-2 text-xs text-ink-muted">Prices include GST.</p>
        </DrawerSection>

        {formError ? (
          <p role="alert" className="pb-2 text-[13px] font-medium text-danger">
            {formError}
          </p>
        ) : null}
      </form>
    </Drawer>
  );
}
