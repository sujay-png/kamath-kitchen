'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, ChevronLeft, MessageCircle, Phone } from 'lucide-react';
import { ApiRequestError } from '@kfe/api-client';
import { STATUS_LABEL, formatINR, type CustomerDetail } from '@kfe/shared';
import {
  Button,
  Card,
  CardHeader,
  EmptyState,
  Input,
  PageHeader,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  buttonClass,
} from '@kfe/ui';
import { AddressBook } from '@/components/customers/address-book';
import { Field } from '@/components/field-label';
import { OrderDrawer } from '@/components/orders/order-drawer';
import { PaymentText, typeMeta } from '@/components/orders/order-card';
import { useStaff } from '@/components/staff-provider';
import { api } from '@/lib/api';
import { dateIST, dateTimeIST, phoneLabel, telHref, waHref } from '@/lib/format';

export default function CustomerPage() {
  const { id } = useParams<{ id: string }>();
  const { me } = useStaff();
  const canTakeMoney = ['owner', 'manager', 'cashier'].includes(me.role);
  const [c, setC] = useState<CustomerDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openOrder, setOpenOrder] = useState<string | null>(null);

  const load = useCallback(() => {
    api.customers
      .get(id)
      .then(setC, (e: unknown) =>
        setError(e instanceof ApiRequestError ? e.message : 'Could not load this customer.'),
      );
  }, [id]);

  useEffect(load, [load]);

  const back = (
    <Link
      href="/customers"
      className="mb-3 inline-flex items-center gap-1 text-[13px] font-medium text-ink-muted hover:text-ink"
    >
      <ChevronLeft className="size-4" /> Customers
    </Link>
  );

  if (error || !c)
    return (
      <>
        {back}
        <Card>
          <EmptyState
            title={error ? 'Could not open this customer' : 'Loading…'}
            description={error}
          />
        </Card>
      </>
    );

  const avg = c.orderCount ? Math.round(c.spentPaise / c.orderCount) : 0;

  return (
    <>
      {back}
      <PageHeader
        title={c.name ?? phoneLabel(c.phone)}
        description={
          <>
            <span className="tabular-nums">{phoneLabel(c.phone)}</span> · customer since{' '}
            {dateIST(c.createdAt)}
          </>
        }
        actions={
          <>
            <a href={telHref(c.phone)} className={buttonClass({ size: 'sm' })}>
              <Phone /> Call
            </a>
            <a
              href={waHref(c.phone)}
              target="_blank"
              rel="noreferrer"
              className={buttonClass({ size: 'sm' })}
            >
              <MessageCircle /> WhatsApp
            </a>
          </>
        }
      />

      <Card className="mb-4 grid grid-cols-2 divide-line-subtle sm:grid-cols-4 sm:divide-x">
        <Stat label="Orders" value={String(c.orderCount)}>
          {c.cancelledCount ? `${c.cancelledCount} cancelled` : null}
        </Stat>
        <Stat label="Total spent" value={formatINR(c.spentPaise)}>
          {c.duePaise ? <span className="text-danger">{formatINR(c.duePaise)} unpaid</span> : null}
        </Stat>
        <Stat label="Average order" value={c.orderCount ? formatINR(avg) : '—'} />
        <Stat label="Last order" value={c.lastOrderAt ? dateIST(c.lastOrderAt) : '—'}>
          {c.firstOrderAt ? `First ${dateIST(c.firstOrderAt)}` : null}
        </Stat>
      </Card>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <h2 className="mb-2 text-sm font-semibold">Orders</h2>
          {c.orders.length === 0 ? (
            <Card>
              <EmptyState title="No orders yet" />
            </Card>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Order</TH>
                  <TH>Items</TH>
                  <TH>Status</TH>
                  <TH>Payment</TH>
                  <TH align="right">Amount</TH>
                </TR>
              </THead>
              <TBody>
                {c.orders.map((o) => (
                  <TR key={o.id} className="cursor-pointer" onClick={() => setOpenOrder(o.id)}>
                    <TD>
                      <p className="font-semibold">#{o.number}</p>
                      <p className="text-xs text-ink-muted">
                        {dateTimeIST(o.placedAt)} · {typeMeta(o).label}
                      </p>
                    </TD>
                    <TD className="max-w-[260px] truncate text-ink-soft">
                      {o.items
                        .map(
                          (i) =>
                            `${i.quantity}× ${i.name}${i.variantName ? ` (${i.variantName})` : ''}`,
                        )
                        .join(', ')}
                    </TD>
                    <TD
                      className={
                        o.status === 'cancelled' ? 'text-ink-muted line-through' : 'text-ink-soft'
                      }
                    >
                      {STATUS_LABEL[o.status]}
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
          {c.orderCount + c.cancelledCount > c.orders.length ? (
            <p className="mt-2 text-xs text-ink-muted">Showing the latest {c.orders.length}.</p>
          ) : null}
        </div>

        <div className="grid gap-4">
          <DetailsCard c={c} onSaved={setC} />
          <AddressBook c={c} onChanged={setC} />
        </div>
      </div>

      <OrderDrawer
        orderId={openOrder}
        canCancel={canTakeMoney}
        canTakePayment={canTakeMoney}
        onClose={() => setOpenOrder(null)}
        onChanged={load}
      />
    </>
  );
}

function Stat({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="px-4 py-3">
      <p className="text-xs font-medium text-ink-muted">{label}</p>
      <p className="mt-0.5 text-lg font-bold tabular-nums">{value}</p>
      {children ? <p className="text-xs text-ink-muted">{children}</p> : null}
    </div>
  );
}

function DetailsCard({ c, onSaved }: { c: CustomerDetail; onSaved: (c: CustomerDetail) => void }) {
  const initial = () => ({
    name: c.name ?? '',
    email: c.email ?? '',
    gstin: c.gstin ?? '',
    notes: c.notes ?? '',
  });
  const [f, setF] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const dirty = JSON.stringify(f) !== JSON.stringify(initial());

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setSaved(false);
    setF((x) => ({ ...x, [k]: e.target.value }));
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      onSaved(await api.customers.update(c.id, f));
      setSaved(true);
    } catch (err) {
      if (err instanceof ApiRequestError && Array.isArray(err.details)) {
        setErrors(
          Object.fromEntries(
            (err.details as { path: string; message: string }[]).map((d) => [d.path, d.message]),
          ),
        );
      } else setErrors({ form: err instanceof ApiRequestError ? err.message : 'Could not save.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Details" />
      <form onSubmit={save} className="grid gap-3 p-4" noValidate>
        <Field label="Name" error={errors['name']}>
          <Input value={f.name} onChange={set('name')} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Email" error={errors['email']}>
            <Input value={f.email} onChange={set('email')} type="email" placeholder="Optional" />
          </Field>
          <Field label="GSTIN" error={errors['gstin']} hint="For business bills">
            <Input value={f.gstin} onChange={set('gstin')} placeholder="Optional" />
          </Field>
        </div>
        <Field
          label="Notes for staff"
          error={errors['notes']}
          hint="Shown in Quick bill when this number is typed"
        >
          <textarea
            value={f.notes}
            onChange={set('notes')}
            rows={2}
            placeholder="e.g. Less spicy · ring the bell twice"
            className="rounded-md border border-line bg-surface px-3 py-2 text-[13px] outline-none placeholder:text-ink-faint focus:border-ink"
          />
        </Field>
        <div className="flex items-center gap-3">
          <Button type="submit" variant="dark" size="sm" loading={busy} disabled={!dirty}>
            Save
          </Button>
          {errors['form'] ? (
            <span role="alert" className="text-xs font-medium text-danger">
              {errors['form']}
            </span>
          ) : saved && !dirty ? (
            <span role="status" className="flex items-center gap-1 text-xs text-success">
              <CheckCircle2 className="size-3.5" /> Saved
            </span>
          ) : null}
        </div>
      </form>
    </Card>
  );
}
