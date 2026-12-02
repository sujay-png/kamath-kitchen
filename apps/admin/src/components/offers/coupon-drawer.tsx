'use client';

import { useEffect, useState } from 'react';
import { ApiRequestError } from '@kfe/api-client';
import { describeCoupon, rupeesToPaise, type Coupon, type CouponInput } from '@kfe/shared';
import { Button, Drawer, DrawerSection, Input, Segmented, Switch } from '@kfe/ui';
import { Field } from '@/components/field-label';
import { api } from '@/lib/api';

type Form = {
  code: string;
  type: 'flat' | 'percent';
  /** rupees for flat, % for percent */
  value: string;
  max: string;
  min: string;
  starts: string;
  ends: string;
  total: string;
  perCustomer: string;
  active: boolean;
};

const blank: Form = {
  code: '',
  type: 'flat',
  value: '',
  max: '',
  min: '',
  starts: '',
  ends: '',
  total: '',
  perCustomer: '1',
  active: true,
};

/** ISO instant → YYYY-MM-DD in IST, for <input type="date"> */
const istDate = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(iso)) : '';

const toForm = (c: Coupon): Form => ({
  code: c.code,
  type: c.type,
  value: c.type === 'flat' ? String(c.value / 100) : String(c.value / 100),
  max: c.maxDiscountPaise ? String(c.maxDiscountPaise / 100) : '',
  min: c.minOrderPaise ? String(c.minOrderPaise / 100) : '',
  starts: istDate(c.startsAt),
  // Stored as the start of the day after; show the last day it works.
  ends: c.endsAt ? istDate(new Date(new Date(c.endsAt).getTime() - 1).toISOString()) : '',
  total: c.totalLimit ? String(c.totalLimit) : '',
  perCustomer: c.perCustomerLimit ? String(c.perCustomerLimit) : '',
  active: c.active,
});

const num = (s: string) => (s.trim() === '' ? null : Number(s));

export function CouponDrawer({
  coupon,
  onClose,
  onSaved,
}: {
  /** null = closed, 'new' = create */
  coupon: Coupon | 'new' | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState<Form>(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const isNew = coupon === 'new';

  useEffect(() => {
    if (coupon === null) return;
    setF(coupon === 'new' ? blank : toForm(coupon));
    setErrors({});
  }, [coupon]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  function build(): CouponInput | null {
    const errs: Record<string, string> = {};
    const value = num(f.value);
    if (value === null || !Number.isFinite(value) || value <= 0)
      errs['value'] = 'Enter the discount';
    const money = (s: string, key: string) => {
      const n = num(s);
      if (n !== null && (!Number.isFinite(n) || n < 0)) errs[key] = 'Enter an amount in rupees';
      return n === null ? null : rupeesToPaise(n);
    };
    const count = (s: string, key: string) => {
      const n = num(s);
      if (n !== null && (!Number.isInteger(n) || n < 1)) errs[key] = 'Whole number, 1 or more';
      return n;
    };
    const max = money(f.max, 'maxDiscountPaise');
    const min = money(f.min, 'minOrderPaise') ?? 0;
    const total = count(f.total, 'totalLimit');
    const per = count(f.perCustomer, 'perCustomerLimit');
    setErrors(errs);
    if (Object.keys(errs).length) return null;
    return {
      code: f.code,
      type: f.type,
      value: f.type === 'flat' ? rupeesToPaise(value!) : Math.round(value! * 100),
      maxDiscountPaise: f.type === 'percent' ? max : null,
      minOrderPaise: min,
      totalLimit: total,
      perCustomerLimit: per,
      // Dates are whole days in IST: from the start of the first day to the end of the last.
      startsAt: f.starts ? `${f.starts}T00:00:00+05:30` : null,
      endsAt: f.ends
        ? new Date(new Date(`${f.ends}T00:00:00+05:30`).getTime() + 86_400_000).toISOString()
        : null,
      active: f.active,
    };
  }

  async function save() {
    const body = build();
    if (!body || coupon === null) return;
    setBusy(true);
    try {
      if (coupon === 'new') await api.coupons.create(body);
      else await api.coupons.update(coupon.id, body);
      onSaved();
      onClose();
    } catch (e) {
      if (e instanceof ApiRequestError && Array.isArray(e.details)) {
        setErrors(
          Object.fromEntries(
            (e.details as { path: string; message: string }[]).map((d) => [d.path, d.message]),
          ),
        );
      } else setErrors({ form: e instanceof ApiRequestError ? e.message : 'Could not save.' });
    } finally {
      setBusy(false);
    }
  }

  const preview = (() => {
    const v = num(f.value);
    if (!v || v <= 0) return null;
    return describeCoupon({
      type: f.type,
      value: f.type === 'flat' ? rupeesToPaise(v) : Math.round(v * 100),
      maxDiscountPaise: f.type === 'percent' && num(f.max) ? rupeesToPaise(num(f.max)!) : null,
      minOrderPaise: num(f.min) ? rupeesToPaise(num(f.min)!) : 0,
    });
  })();

  return (
    <Drawer
      open={coupon !== null}
      onClose={onClose}
      title={
        isNew ? 'New coupon' : `Edit ${typeof coupon === 'object' && coupon ? coupon.code : ''}`
      }
      description={
        isNew
          ? 'Staff type the code in Quick bill; the website will use the same coupons.'
          : undefined
      }
      width={480}
      footer={
        <>
          {errors['form'] ? (
            <span role="alert" className="mr-auto text-xs font-medium text-danger">
              {errors['form']}
            </span>
          ) : null}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="dark" loading={busy} onClick={() => void save()}>
            {isNew ? 'Create coupon' : 'Save'}
          </Button>
        </>
      }
    >
      <DrawerSection title="Offer">
        <div className="grid gap-3.5">
          <Field label="Code" error={errors['code']} hint="Letters and digits, e.g. WELCOME50">
            <Input
              value={f.code}
              onChange={(e) => set('code', e.target.value.toUpperCase().replace(/\s/g, ''))}
              placeholder="WELCOME50"
            />
          </Field>
          <Segmented
            label="Discount type"
            value={f.type}
            onValueChange={(v) => set('type', v)}
            options={[
              { value: 'flat', label: '₹ off' },
              { value: 'percent', label: '% off' },
            ]}
            className="flex [&>button]:flex-1 [&>button]:justify-center"
          />
          <div className="grid grid-cols-2 gap-3">
            <Field
              label={f.type === 'flat' ? 'Discount (₹)' : 'Discount (%)'}
              error={errors['value']}
            >
              <Input
                value={f.value}
                onChange={(e) => set('value', e.target.value)}
                inputMode="decimal"
                placeholder={f.type === 'flat' ? '100' : '10'}
              />
            </Field>
            {f.type === 'percent' ? (
              <Field
                label="Maximum discount (₹)"
                hint="Optional cap"
                error={errors['maxDiscountPaise']}
              >
                <Input
                  value={f.max}
                  onChange={(e) => set('max', e.target.value)}
                  inputMode="decimal"
                  placeholder="150"
                />
              </Field>
            ) : null}
            <Field
              label="Minimum order (₹)"
              hint="Item total, before fees"
              error={errors['minOrderPaise']}
            >
              <Input
                value={f.min}
                onChange={(e) => set('min', e.target.value)}
                inputMode="decimal"
                placeholder="0"
              />
            </Field>
          </div>
          {preview ? (
            <p className="rounded-md bg-sunken px-3 py-2 text-[13px]">
              Customers get <b>{preview}</b>
            </p>
          ) : null}
        </div>
      </DrawerSection>

      <DrawerSection title="When and how often">
        <div className="grid gap-3.5">
          <div className="grid grid-cols-2 gap-3">
            <Field label="First day" hint="Empty = from now" error={errors['startsAt']}>
              <input
                type="date"
                value={f.starts}
                onChange={(e) => set('starts', e.target.value)}
                className="h-9 rounded-md border border-line bg-surface px-2.5 text-[13px] outline-none focus:border-ink"
                aria-label="First day"
              />
            </Field>
            <Field label="Last day" hint="Empty = no end" error={errors['endsAt']}>
              <input
                type="date"
                value={f.ends}
                min={f.starts || undefined}
                onChange={(e) => set('ends', e.target.value)}
                className="h-9 rounded-md border border-line bg-surface px-2.5 text-[13px] outline-none focus:border-ink"
                aria-label="Last day"
              />
            </Field>
            <Field label="Total uses" hint="Empty = unlimited" error={errors['totalLimit']}>
              <Input
                value={f.total}
                onChange={(e) => set('total', e.target.value)}
                inputMode="numeric"
                placeholder="Unlimited"
              />
            </Field>
            <Field
              label="Uses per customer"
              hint="Counted by phone number"
              error={errors['perCustomerLimit']}
            >
              <Input
                value={f.perCustomer}
                onChange={(e) => set('perCustomer', e.target.value)}
                inputMode="numeric"
                placeholder="Unlimited"
              />
            </Field>
          </div>
          <label className="flex items-center justify-between text-[13px]">
            <span>
              <span className="font-semibold">Active</span>
              <span className="block text-xs text-ink-muted">
                Pause to stop it working without deleting it
              </span>
            </span>
            <Switch checked={f.active} onCheckedChange={(v) => set('active', v)} label="Active" />
          </label>
        </div>
      </DrawerSection>
    </Drawer>
  );
}
