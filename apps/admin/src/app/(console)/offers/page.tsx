'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { ApiRequestError } from '@kfe/api-client';
import {
  COUPON_STATUS_LABEL,
  couponStatus,
  describeCoupon,
  formatINR,
  type Coupon,
  type CouponStatus,
} from '@kfe/shared';
import {
  Button,
  Card,
  EmptyState,
  PageHeader,
  Status,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  type Tone,
} from '@kfe/ui';
import { CouponDrawer } from '@/components/offers/coupon-drawer';
import { api } from '@/lib/api';
import { dateIST } from '@/lib/format';

const TONE: Record<CouponStatus, Tone> = {
  live: 'success',
  scheduled: 'info',
  expired: 'muted',
  used_up: 'muted',
  paused: 'warning',
};

function validity(c: Coupon) {
  // endsAt is the start of the day after the last day.
  const last = c.endsAt ? dateIST(new Date(new Date(c.endsAt).getTime() - 1).toISOString()) : null;
  if (c.startsAt && last) return `${dateIST(c.startsAt)} – ${last}`;
  if (c.startsAt) return `From ${dateIST(c.startsAt)}`;
  if (last) return `Until ${last}`;
  return 'No end date';
}

export default function OffersPage() {
  const [coupons, setCoupons] = useState<Coupon[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Coupon | 'new' | null>(null);

  const load = useCallback(() => {
    api.coupons.list().then(
      (c) => {
        setCoupons(c);
        setError(null);
      },
      (e: unknown) =>
        setError(e instanceof ApiRequestError ? e.message : 'Could not load coupons.'),
    );
  }, []);
  useEffect(load, [load]);

  return (
    <>
      <PageHeader
        title="Offers"
        description="Coupon codes for counter, phone and (soon) website orders."
        actions={
          <Button variant="dark" onClick={() => setEditing('new')}>
            <Plus /> New coupon
          </Button>
        }
      />

      {error ? (
        <Card>
          <EmptyState title="Could not load coupons" description={error} />
        </Card>
      ) : !coupons ? (
        <Card className="p-6 text-[13px] text-ink-muted">Loading…</Card>
      ) : coupons.length === 0 ? (
        <Card>
          <EmptyState
            title="No coupons yet"
            description="Create a code like WELCOME50 for first orders or a festival offer."
            action={
              <Button variant="dark" onClick={() => setEditing('new')}>
                <Plus /> New coupon
              </Button>
            }
          />
        </Card>
      ) : (
        <Table>
          <THead>
            <TR>
              <TH>Code</TH>
              <TH>Offer</TH>
              <TH>Valid</TH>
              <TH align="right">Used</TH>
              <TH align="right">Discount given</TH>
              <TH align="right">Sales with it</TH>
              <TH>Status</TH>
            </TR>
          </THead>
          <TBody>
            {coupons.map((c) => {
              const s = couponStatus(c);
              return (
                <TR key={c.id} className="cursor-pointer" onClick={() => setEditing(c)}>
                  <TD className="font-semibold tracking-wide">{c.code}</TD>
                  <TD>
                    {describeCoupon(c)}
                    {c.perCustomerLimit ? (
                      <span className="block text-xs text-ink-muted">
                        {c.perCustomerLimit === 1
                          ? 'Once per customer'
                          : `${c.perCustomerLimit} times per customer`}
                      </span>
                    ) : null}
                  </TD>
                  <TD className="text-ink-soft">{validity(c)}</TD>
                  <TD align="right">
                    {c.usedCount}
                    {c.totalLimit ? (
                      <span className="text-ink-muted"> / {c.totalLimit}</span>
                    ) : null}
                  </TD>
                  <TD align="right">{formatINR(c.discountGivenPaise)}</TD>
                  <TD align="right">{formatINR(c.salesPaise)}</TD>
                  <TD>
                    <Status tone={TONE[s]}>{COUPON_STATUS_LABEL[s]}</Status>
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      )}

      <p className="mt-3 text-xs text-ink-muted">
        Website banners and featured sections will be managed here once the website is built (phase
        2).
      </p>

      <CouponDrawer coupon={editing} onClose={() => setEditing(null)} onSaved={load} />
    </>
  );
}
