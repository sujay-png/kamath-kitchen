import { z } from 'zod';
import { formatINR } from './money.js';

export type CouponLike = {
  code: string;
  type: 'flat' | 'percent';
  /** flat: paise · percent: basis points */
  value: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  totalLimit: number | null;
  usedCount: number;
  startsAt: string | Date | null;
  endsAt: string | Date | null;
  active: boolean;
};

export type CouponStatus = 'live' | 'scheduled' | 'expired' | 'used_up' | 'paused';

export const COUPON_STATUS_LABEL: Record<CouponStatus, string> = {
  live: 'Live',
  scheduled: 'Starts later',
  expired: 'Ended',
  used_up: 'Fully used',
  paused: 'Paused',
};

const t = (d: string | Date | null) => (d === null ? null : new Date(d).getTime());

export function couponStatus(c: CouponLike, now = new Date()): CouponStatus {
  if (!c.active) return 'paused';
  const at = now.getTime();
  const end = t(c.endsAt);
  if (end !== null && end <= at) return 'expired';
  if (c.totalLimit !== null && c.usedCount >= c.totalLimit) return 'used_up';
  const start = t(c.startsAt);
  if (start !== null && start > at) return 'scheduled';
  return 'live';
}

/** Why a coupon can't be used right now (null = it can). Same wording on screen and in the API. */
export function couponBlock(
  c: CouponLike,
  now = new Date(),
): { code: string; message: string } | null {
  switch (couponStatus(c, now)) {
    case 'live':
      return null;
    case 'used_up':
      return { code: 'coupon_used_up', message: `Coupon ${c.code} has been fully used.` };
    case 'scheduled':
      return { code: 'coupon_invalid', message: `Coupon ${c.code} hasn't started yet.` };
    case 'expired':
      return { code: 'coupon_invalid', message: `Coupon ${c.code} has ended.` };
    case 'paused':
      return { code: 'coupon_invalid', message: `Coupon ${c.code} is paused.` };
  }
}

/** "₹100 off on ₹500+" · "10% off up to ₹150" */
export function describeCoupon(
  c: Pick<CouponLike, 'type' | 'value' | 'maxDiscountPaise' | 'minOrderPaise'>,
): string {
  const off =
    c.type === 'flat'
      ? `${formatINR(c.value)} off`
      : `${c.value / 100}% off${c.maxDiscountPaise ? ` up to ${formatINR(c.maxDiscountPaise)}` : ''}`;
  return c.minOrderPaise > 0 ? `${off} on ${formatINR(c.minOrderPaise)}+` : off;
}

// ── API shapes ─────────────────────────────────────────

export const CouponSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  type: z.enum(['flat', 'percent']),
  value: z.number().int(),
  maxDiscountPaise: z.number().int().nullable(),
  minOrderPaise: z.number().int(),
  perCustomerLimit: z.number().int().nullable(),
  totalLimit: z.number().int().nullable(),
  usedCount: z.number().int(),
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  active: z.boolean(),
  createdAt: z.string(),
  /** Non-cancelled orders that used it */
  orders: z.number().int(),
  discountGivenPaise: z.number().int(),
  salesPaise: z.number().int(),
});
export type Coupon = z.infer<typeof CouponSchema>;

export const CouponListSchema = z.object({ coupons: z.array(CouponSchema) });

const optLimit = z.number().int().min(1).max(1_000_000).nullable();
const optDate = z.string().datetime({ offset: true }).nullable();

export const CouponInputSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{3,20}$/, '3–20 letters or digits, no spaces'),
    type: z.enum(['flat', 'percent']),
    /** flat: paise · percent: basis points */
    value: z.number().int().min(1, 'Enter the discount'),
    maxDiscountPaise: z.number().int().min(1).nullable().default(null),
    minOrderPaise: z.number().int().min(0).default(0),
    perCustomerLimit: optLimit.default(null),
    totalLimit: optLimit.default(null),
    startsAt: optDate.default(null),
    endsAt: optDate.default(null),
    active: z.boolean().default(true),
  })
  .refine((c) => c.type !== 'percent' || c.value <= 10_000, {
    message: 'At most 100%',
    path: ['value'],
  })
  .refine((c) => c.type !== 'flat' || c.minOrderPaise === 0 || c.value <= c.minOrderPaise, {
    message: 'The discount is bigger than the minimum order',
    path: ['value'],
  })
  .refine((c) => !c.startsAt || !c.endsAt || new Date(c.endsAt) > new Date(c.startsAt), {
    message: 'Ends before it starts',
    path: ['endsAt'],
  });
export type CouponInput = z.input<typeof CouponInputSchema>;

/** Quick bill preview: would this code work on this bill? */
export const CouponCheckQuerySchema = z.object({
  code: z.string().trim().toUpperCase().min(1).max(30),
  subtotal: z.coerce.number().int().min(0).max(100_000_000),
  phone: z.string().trim().max(20).optional(),
});

export const CouponCheckSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
  /** The rule to preview with priceOrder when ok */
  rule: z
    .object({
      code: z.string(),
      type: z.enum(['flat', 'percent']),
      value: z.number().int(),
      maxDiscountPaise: z.number().int().nullable(),
      minOrderPaise: z.number().int(),
    })
    .nullable(),
});
export type CouponCheck = z.infer<typeof CouponCheckSchema>;
