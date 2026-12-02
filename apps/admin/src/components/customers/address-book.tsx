'use client';

import { useState, type FormEvent } from 'react';
import { MapPin, Plus } from 'lucide-react';
import { ApiRequestError } from '@kfe/api-client';
import type { CustomerDetail, SaveAddress, SavedAddress } from '@kfe/shared';
import { Button, Card, CardHeader, Input } from '@kfe/ui';
import { Field } from '@/components/field-label';
import { api } from '@/lib/api';

type Form = { label: string; line1: string; area: string; landmark: string; pincode: string };
const blank: Form = { label: '', line1: '', area: '', landmark: '', pincode: '' };
const toForm = (a: SavedAddress): Form => ({
  label: a.label ?? '',
  line1: a.line1,
  area: a.area ?? '',
  landmark: a.landmark ?? '',
  pincode: a.pincode ?? '',
});

/** Saved delivery addresses. Phone delivery orders add to this book automatically. */
export function AddressBook({
  c,
  onChanged,
}: {
  c: CustomerDetail;
  onChanged: (c: CustomerDetail) => void;
}) {
  /** null = closed, 'new' = adding, otherwise the address id being edited */
  const [editing, setEditing] = useState<string | null>(null);
  const [f, setF] = useState<Form>(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const open = (id: string, form: Form) => {
    setEditing(id);
    setF(form);
    setErrors({});
  };

  async function run(key: string, fn: () => Promise<CustomerDetail>) {
    setBusy(key);
    setErrors({});
    try {
      onChanged(await fn());
      return true;
    } catch (err) {
      if (err instanceof ApiRequestError && Array.isArray(err.details)) {
        setErrors(
          Object.fromEntries(
            (err.details as { path: string; message: string }[]).map((d) => [d.path, d.message]),
          ),
        );
      } else setErrors({ form: err instanceof ApiRequestError ? err.message : 'Could not save.' });
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const body: SaveAddress = {
      line1: f.line1,
      area: f.area,
      ...(f.label.trim() ? { label: f.label } : {}),
      ...(f.landmark.trim() ? { landmark: f.landmark } : {}),
      ...(f.pincode.trim() ? { pincode: f.pincode } : {}),
    };
    const ok = await run('save', () =>
      editing === 'new'
        ? api.customers.addAddress(c.id, body)
        : api.customers.updateAddress(c.id, editing!, body),
    );
    if (ok) setEditing(null);
  }

  const makeDefault = (a: SavedAddress) =>
    run(a.id, () =>
      api.customers.updateAddress(c.id, a.id, {
        line1: a.line1,
        area: a.area ?? '',
        ...(a.label ? { label: a.label } : {}),
        ...(a.landmark ? { landmark: a.landmark } : {}),
        ...(a.pincode ? { pincode: a.pincode } : {}),
        isDefault: true,
      }),
    );

  const remove = (a: SavedAddress) => {
    if (!window.confirm(`Remove “${a.line1}” from ${c.name ?? 'this customer'}'s addresses?`))
      return;
    void run(a.id, () => api.customers.removeAddress(c.id, a.id));
  };

  const form = (
    <form onSubmit={save} className="grid gap-2.5 bg-raised p-4" noValidate>
      <div className="grid grid-cols-[1fr_96px] gap-2">
        <Field label="House / street" error={errors['line1']}>
          <Input
            value={f.line1}
            onChange={(e) => setF({ ...f, line1: e.target.value })}
            autoFocus
          />
        </Field>
        <Field label="Label">
          <Input
            value={f.label}
            onChange={(e) => setF({ ...f, label: e.target.value })}
            placeholder="Home"
          />
        </Field>
      </div>
      <div className="grid grid-cols-[1fr_1fr_96px] gap-2">
        <Field label="Area" error={errors['area']}>
          <Input value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} />
        </Field>
        <Field label="Landmark">
          <Input value={f.landmark} onChange={(e) => setF({ ...f, landmark: e.target.value })} />
        </Field>
        <Field label="Pincode" error={errors['pincode']}>
          <Input
            value={f.pincode}
            onChange={(e) => setF({ ...f, pincode: e.target.value })}
            inputMode="numeric"
          />
        </Field>
      </div>
      <div className="flex items-center gap-2">
        <Button type="submit" variant="dark" size="sm" loading={busy === 'save'}>
          {editing === 'new' ? 'Add address' : 'Save address'}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(null)}>
          Cancel
        </Button>
        {errors['form'] ? (
          <span role="alert" className="text-xs font-medium text-danger">
            {errors['form']}
          </span>
        ) : null}
      </div>
    </form>
  );

  return (
    <Card>
      <CardHeader
        title="Addresses"
        description="Phone delivery orders save new addresses here"
        actions={
          editing === null ? (
            <Button size="sm" onClick={() => open('new', blank)}>
              <Plus /> Add
            </Button>
          ) : null
        }
      />
      {editing === 'new' ? form : null}
      {c.addresses.length === 0 && editing !== 'new' ? (
        <p className="px-4 py-6 text-center text-[13px] text-ink-muted">No saved addresses</p>
      ) : (
        <ul className="divide-y divide-line-subtle">
          {c.addresses.map((a) =>
            editing === a.id ? (
              <li key={a.id}>{form}</li>
            ) : (
              <li key={a.id} className="flex gap-2.5 px-4 py-3 text-[13px]">
                <MapPin className="mt-0.5 size-4 shrink-0 text-ink-muted" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {a.label ? `${a.label} · ` : ''}
                    {a.line1}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {[a.area, a.landmark && `near ${a.landmark}`, a.city, a.pincode]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                  <div className="mt-1.5 flex gap-3 text-xs font-medium">
                    {a.isDefault ? (
                      <span className="text-ink-muted">Default</span>
                    ) : (
                      <button
                        type="button"
                        className="text-ink-soft hover:text-ink disabled:opacity-50"
                        disabled={busy !== null}
                        onClick={() => void makeDefault(a)}
                      >
                        Make default
                      </button>
                    )}
                    <button
                      type="button"
                      className="text-ink-soft hover:text-ink"
                      onClick={() => open(a.id, toForm(a))}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="text-danger hover:underline disabled:opacity-50"
                      disabled={busy !== null}
                      onClick={() => remove(a)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </li>
            ),
          )}
        </ul>
      )}
    </Card>
  );
}
