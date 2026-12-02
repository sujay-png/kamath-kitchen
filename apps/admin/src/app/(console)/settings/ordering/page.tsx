'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, ChevronLeft } from 'lucide-react';
import { ApiRequestError } from '@kfe/api-client';
import { DAYS, DAY_LABEL, rupeesToPaise, type StoreSettings } from '@kfe/shared';
import { Button, Card, CardHeader, Input, PageHeader, Switch, cn } from '@kfe/ui';
import { Field } from '@/components/field-label';
import { useStaff } from '@/components/staff-provider';
import { useStore } from '@/lib/use-store';

type Money = { fee: string; freeAbove: string; minOrder: string };
const rupees = (p: number) => String(p / 100);

export default function OrderingSettingsPage() {
  const { me } = useStaff();
  const canEdit = me.role === 'owner' || me.role === 'manager';
  const { store, update } = useStore();
  const [s, setS] = useState<StoreSettings | null>(null);
  const [money, setMoney] = useState<Money>({ fee: '', freeAbove: '', minOrder: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (store && !s) {
      setS(store.settings);
      setMoney({
        fee: rupees(store.settings.delivery.feePaise),
        freeAbove: rupees(store.settings.delivery.freeAbovePaise),
        minOrder: rupees(store.settings.delivery.minOrderPaise),
      });
    }
  }, [store, s]);

  const patch = (fn: (x: StoreSettings) => StoreSettings) => {
    setSaved(false);
    setS((x) => (x ? fn(x) : x));
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!s) return;
    const errs: Record<string, string> = {};
    const toPaise = (v: string, key: string) => {
      const n = Number(v.trim() === '' ? '0' : v);
      if (!Number.isFinite(n) || n < 0) errs[key] = 'Enter an amount in rupees';
      return rupeesToPaise(Number.isFinite(n) && n >= 0 ? n : 0);
    };
    const settings: StoreSettings = {
      ...s,
      delivery: {
        ...s.delivery,
        feePaise: toPaise(money.fee, 'fee'),
        freeAbovePaise: toPaise(money.freeAbove, 'freeAbove'),
        minOrderPaise: toPaise(money.minOrder, 'minOrder'),
      },
    };
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setError(null);
    try {
      const next = await update({ settings });
      setS(next.settings);
      setSaved(true);
    } catch (err) {
      if (
        err instanceof ApiRequestError &&
        err.code === 'validation_failed' &&
        Array.isArray(err.details)
      ) {
        setErrors(
          Object.fromEntries(
            (err.details as { path: string; message: string }[]).map((d) => [
              d.path.replace(/^settings\./, ''),
              d.message,
            ]),
          ),
        );
        setError('Check the highlighted fields.');
      } else setError(err instanceof ApiRequestError ? err.message : 'Could not save. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Link
        href="/settings"
        className="mb-3 inline-flex items-center gap-1 text-[13px] font-medium text-ink-muted hover:text-ink"
      >
        <ChevronLeft className="size-4" /> Settings
      </Link>
      <PageHeader
        title="Ordering & delivery"
        description="Delivery charges, opening hours and how bills are totalled."
      />
      {!s ? (
        <Card className="p-6 text-[13px] text-ink-muted">Loading…</Card>
      ) : (
        <form onSubmit={save} className="grid max-w-3xl gap-4" noValidate>
          <fieldset disabled={!canEdit} className="contents">
            <Card>
              <CardHeader
                title="Delivery"
                actions={
                  <Switch
                    checked={s.delivery.enabled}
                    onCheckedChange={(v) =>
                      patch((x) => ({ ...x, delivery: { ...x.delivery, enabled: v } }))
                    }
                    label="Delivery on"
                  />
                }
              />
              <div
                className={cn(
                  'grid gap-3.5 p-4 sm:grid-cols-3',
                  !s.delivery.enabled && 'opacity-50',
                )}
              >
                <Field
                  label="Delivery fee (₹)"
                  error={errors['fee'] ?? errors['delivery.feePaise']}
                >
                  <Input
                    value={money.fee}
                    onChange={(e) => setMoney((m) => ({ ...m, fee: e.target.value }))}
                    inputMode="decimal"
                  />
                </Field>
                <Field
                  label="Free delivery above (₹)"
                  hint="0 = always charge"
                  error={errors['freeAbove']}
                >
                  <Input
                    value={money.freeAbove}
                    onChange={(e) => setMoney((m) => ({ ...m, freeAbove: e.target.value }))}
                    inputMode="decimal"
                  />
                </Field>
                <Field label="Minimum order (₹)" hint="0 = no minimum" error={errors['minOrder']}>
                  <Input
                    value={money.minOrder}
                    onChange={(e) => setMoney((m) => ({ ...m, minOrder: e.target.value }))}
                    inputMode="decimal"
                  />
                </Field>
                <div className="sm:col-span-3">
                  <Field
                    label="Areas you deliver to"
                    hint="Shown to staff taking phone orders"
                    error={errors['delivery.areas']}
                  >
                    <Input
                      value={s.delivery.areas}
                      onChange={(e) =>
                        patch((x) => ({ ...x, delivery: { ...x.delivery, areas: e.target.value } }))
                      }
                      placeholder="Kadri, Bejai, Kodialbail, Hampankatta…"
                    />
                  </Field>
                </div>
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Pickup"
                description="Customers collect from the store"
                actions={
                  <Switch
                    checked={s.pickup.enabled}
                    onCheckedChange={(v) => patch((x) => ({ ...x, pickup: { enabled: v } }))}
                    label="Pickup on"
                  />
                }
              />
            </Card>

            <Card>
              <CardHeader
                title="Opening hours"
                description="Used for the “Closes at” label and, later, the website"
              />
              <div className="divide-y divide-line-subtle">
                {DAYS.map((d) => {
                  const h = s.hours[d];
                  return (
                    <div
                      key={d}
                      className="grid grid-cols-[110px_auto_1fr] items-center gap-3 px-4 py-2.5"
                    >
                      <span className="text-[13px] font-medium">{DAY_LABEL[d]}</span>
                      <Switch
                        checked={!h.closed}
                        onCheckedChange={(open) =>
                          patch((x) => ({
                            ...x,
                            hours: { ...x.hours, [d]: { ...h, closed: !open } },
                          }))
                        }
                        label={`Open on ${DAY_LABEL[d]}`}
                      />
                      {h.closed ? (
                        <span className="text-[13px] text-ink-muted">Closed</span>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 text-[13px]">
                          <input
                            type="time"
                            value={h.open}
                            onChange={(e) =>
                              patch((x) => ({
                                ...x,
                                hours: { ...x.hours, [d]: { ...h, open: e.target.value } },
                              }))
                            }
                            className="h-8 rounded-md border border-line bg-surface px-2 outline-none focus:border-ink"
                            aria-label={`${DAY_LABEL[d]} opens`}
                          />
                          <span className="text-ink-muted">to</span>
                          <input
                            type="time"
                            value={h.close}
                            onChange={(e) =>
                              patch((x) => ({
                                ...x,
                                hours: { ...x.hours, [d]: { ...h, close: e.target.value } },
                              }))
                            }
                            className="h-8 rounded-md border border-line bg-surface px-2 outline-none focus:border-ink"
                            aria-label={`${DAY_LABEL[d]} closes`}
                          />
                          {errors[`hours.${d}.close`] ? (
                            <span className="text-xs font-medium text-danger">
                              {errors[`hours.${d}.close`]}
                            </span>
                          ) : null}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card>
              <CardHeader title="Bills" />
              <div className="grid gap-3.5 p-4">
                <label className="flex items-center justify-between gap-3 text-[13px]">
                  <span>
                    <span className="font-semibold">Round totals to the nearest rupee</span>
                    <span className="block text-xs text-ink-muted">
                      Shows a “Round off” line on the bill
                    </span>
                  </span>
                  <Switch
                    checked={s.billing.roundToRupee}
                    onCheckedChange={(v) =>
                      patch((x) => ({ ...x, billing: { ...x.billing, roundToRupee: v } }))
                    }
                    label="Round to rupee"
                  />
                </label>
                <Field
                  label="Message at the bottom of the bill"
                  error={errors['billing.footerNote']}
                >
                  <Input
                    value={s.billing.footerNote}
                    onChange={(e) =>
                      patch((x) => ({
                        ...x,
                        billing: { ...x.billing, footerNote: e.target.value },
                      }))
                    }
                  />
                </Field>
              </div>
            </Card>
          </fieldset>

          {canEdit ? (
            <div className="flex items-center gap-3">
              <Button type="submit" variant="dark" loading={busy}>
                Save changes
              </Button>
              {error ? (
                <span role="alert" className="text-[13px] font-medium text-danger">
                  {error}
                </span>
              ) : saved ? (
                <span
                  role="status"
                  className="flex items-center gap-1.5 text-[13px] font-medium text-success"
                >
                  <CheckCircle2 className="size-4" /> Saved
                </span>
              ) : null}
            </div>
          ) : (
            <p className="text-[13px] text-ink-muted">Only owners and managers can change these.</p>
          )}
        </form>
      )}
    </>
  );
}
