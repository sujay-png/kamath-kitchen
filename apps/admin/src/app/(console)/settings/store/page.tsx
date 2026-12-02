'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, ChevronLeft } from 'lucide-react';
import { ApiRequestError } from '@kfe/api-client';
import { Button, Card, CardHeader, Input, PageHeader } from '@kfe/ui';
import { Field } from '@/components/field-label';
import { useStaff } from '@/components/staff-provider';
import { useStore } from '@/lib/use-store';

const FIELDS = [
  'name',
  'legalName',
  'gstin',
  'fssaiNo',
  'phone',
  'whatsapp',
  'email',
  'addressLine1',
  'addressLine2',
  'city',
  'state',
  'pincode',
  'invoicePrefix',
] as const;
type Form = Record<(typeof FIELDS)[number], string>;

export default function StoreDetailsPage() {
  const { me } = useStaff();
  const canEdit = me.role === 'owner' || me.role === 'manager';
  const { store, update } = useStore();
  const [f, setF] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (store && !f) setF(Object.fromEntries(FIELDS.map((k) => [k, store[k] ?? ''])) as Form);
  }, [store, f]);

  const set = (k: keyof Form) => (e: { target: { value: string } }) => {
    setSaved(false);
    setF((x) => (x ? { ...x, [k]: e.target.value } : x));
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!f) return;
    setBusy(true);
    setErrors({});
    setError(null);
    try {
      const next = await update(f);
      setF(Object.fromEntries(FIELDS.map((k) => [k, next[k] ?? ''])) as Form);
      setSaved(true);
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
      <PageHeader title="Store details" description="Printed on every bill and invoice." />
      {!f ? (
        <Card className="p-6 text-[13px] text-ink-muted">Loading…</Card>
      ) : (
        <form onSubmit={save} className="grid max-w-3xl gap-4" noValidate>
          <fieldset disabled={!canEdit} className="contents">
            <Card>
              <CardHeader title="Business" />
              <div className="grid gap-3.5 p-4 sm:grid-cols-2">
                <Field label="Store name" error={errors['name']}>
                  <Input value={f.name} onChange={set('name')} />
                </Field>
                <Field label="Legal / registered name" error={errors['legalName']}>
                  <Input
                    value={f.legalName}
                    onChange={set('legalName')}
                    placeholder="As on GST certificate"
                  />
                </Field>
                <Field
                  label="GSTIN"
                  error={errors['gstin']}
                  hint="Bills say “Tax Invoice” once this is set"
                >
                  <Input value={f.gstin} onChange={set('gstin')} placeholder="29ABCDE1234F1Z5" />
                </Field>
                <Field label="FSSAI licence no." error={errors['fssaiNo']}>
                  <Input
                    value={f.fssaiNo}
                    onChange={set('fssaiNo')}
                    inputMode="numeric"
                    placeholder="14 digits"
                  />
                </Field>
                <Field
                  label="Invoice prefix"
                  error={errors['invoicePrefix']}
                  hint="Changes apply to new invoices only"
                >
                  <Input
                    value={f.invoicePrefix}
                    onChange={set('invoicePrefix')}
                    placeholder="KFE"
                  />
                </Field>
              </div>
            </Card>

            <Card>
              <CardHeader title="Contact" description="Customers see these on bills" />
              <div className="grid gap-3.5 p-4 sm:grid-cols-3">
                <Field label="Phone" error={errors['phone']}>
                  <Input
                    value={f.phone}
                    onChange={set('phone')}
                    inputMode="tel"
                    placeholder="+91 …"
                  />
                </Field>
                <Field label="WhatsApp" error={errors['whatsapp']}>
                  <Input
                    value={f.whatsapp}
                    onChange={set('whatsapp')}
                    inputMode="tel"
                    placeholder="+91 …"
                  />
                </Field>
                <Field label="Email" error={errors['email']}>
                  <Input value={f.email} onChange={set('email')} type="email" />
                </Field>
              </div>
            </Card>

            <Card>
              <CardHeader title="Address" />
              <div className="grid gap-3.5 p-4 sm:grid-cols-2">
                <Field label="Address line 1" error={errors['addressLine1']}>
                  <Input value={f.addressLine1} onChange={set('addressLine1')} />
                </Field>
                <Field label="Address line 2" error={errors['addressLine2']}>
                  <Input value={f.addressLine2} onChange={set('addressLine2')} />
                </Field>
                <Field label="City" error={errors['city']}>
                  <Input value={f.city} onChange={set('city')} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="State" error={errors['state']}>
                    <Input value={f.state} onChange={set('state')} />
                  </Field>
                  <Field label="Pincode" error={errors['pincode']}>
                    <Input value={f.pincode} onChange={set('pincode')} inputMode="numeric" />
                  </Field>
                </div>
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
