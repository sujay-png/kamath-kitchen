'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import type { CustomerLookup, SavedAddress } from '@kfe/shared';
import { cn } from '@kfe/ui';
import { api } from '@/lib/api';
import { dateIST } from '@/lib/format';

type Found = NonNullable<CustomerLookup['customer']>;

/**
 * Quick bill: once a full phone number is typed, shows whether this is a returning customer,
 * fills in their name if empty, and offers their saved addresses for delivery orders.
 */
export function CustomerHint({
  phone,
  name,
  delivery,
  line1,
  onName,
  onAddress,
}: {
  phone: string;
  name: string;
  delivery: boolean;
  line1: string;
  onName: (name: string) => void;
  onAddress: (a: SavedAddress) => void;
}) {
  const [found, setFound] = useState<Found | null>(null);
  const filledFor = useRef<string | null>(null);
  const digits = phone.replace(/\D/g, '');

  useEffect(() => {
    if (digits.length < 10) {
      setFound(null);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      api.customers.lookup(phone).then(
        (r) => live && setFound(r.customer),
        () => live && setFound(null),
      );
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [digits]);

  // Fill the name once per customer, never over something the cashier typed.
  useEffect(() => {
    if (found?.name && !name.trim() && filledFor.current !== found.id) {
      filledFor.current = found.id;
      onName(found.name);
    }
  }, [found, name, onName]);

  // Pick the default address the first time a delivery order meets this customer.
  useEffect(() => {
    const a = found?.addresses[0];
    if (delivery && a && !line1.trim()) onAddress(a);
  }, [found, delivery]);

  if (digits.length < 10) return null;
  if (!found)
    return <p className="mt-2 text-xs text-ink-muted">New customer — saved with this order.</p>;

  return (
    <div className="mt-2 space-y-1.5 text-xs">
      <p className="text-ink-muted">
        <Link
          href={`/customers/${found.id}`}
          className="font-semibold text-ink hover:underline"
          target="_blank"
        >
          {found.orderCount
            ? `Returning · ${found.orderCount} ${found.orderCount === 1 ? 'order' : 'orders'}`
            : 'Known customer'}
        </Link>
        {found.lastOrderAt ? ` · last ${dateIST(found.lastOrderAt)}` : null}
      </p>
      {found.notes ? (
        <p className="rounded-md bg-raised px-2 py-1.5 text-ink-soft">Note: {found.notes}</p>
      ) : null}
      {delivery && found.addresses.length ? (
        <div className="flex flex-wrap gap-1.5">
          {found.addresses.map((a) => {
            const active = a.line1 === line1;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => onAddress(a)}
                className={cn(
                  'flex max-w-full items-center gap-1 rounded-md border px-2 py-1 text-left',
                  active
                    ? 'border-ink bg-ink text-white'
                    : 'border-line bg-surface hover:border-ink-muted',
                )}
              >
                <MapPin className="size-3 shrink-0" />
                <span className="truncate">
                  {a.label ? `${a.label}: ` : ''}
                  {a.line1}
                  {a.area ? `, ${a.area}` : ''}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
