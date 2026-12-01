/**
 * Order pricing and GST — the one implementation used by the API (authoritative) and the
 * clients (preview). Pure integer paise arithmetic; no floats leave this module.
 *
 * Rules
 * - Menu prices include GST by default (`pricesIncludeTax`), as customers see them.
 * - Coupon discount is applied to items only (not fees) and spread across lines in proportion
 *   to their value, so GST is charged on the discounted amount.
 * - Intra-state supply splits GST into CGST + SGST (half each); inter-state is IGST.
 * - Fees (delivery, packaging) carry their own GST rate, 0 by default.
 * - Optional round-off to the nearest rupee is shown as its own line.
 */
import type { Paise } from './money.js';

export type CouponRule = {
  code: string;
  type: 'flat' | 'percent';
  /** flat: paise off · percent: basis points (1000 = 10%) */
  value: number;
  maxDiscountPaise?: number | null;
  minOrderPaise?: number;
};

export type PriceLineInput = {
  unitPricePaise: Paise;
  quantity: number;
  /** GST rate in basis points: 500 = 5% */
  taxRateBps: number;
  /** Per-line discount already agreed (e.g. manual counter discount), in paise */
  discountPaise?: Paise;
};

export type PriceFeeInput = { amountPaise: Paise; taxRateBps?: number };

export type PriceInput = {
  lines: PriceLineInput[];
  deliveryFee?: PriceFeeInput;
  packagingFee?: PriceFeeInput;
  coupon?: CouponRule | null;
  pricesIncludeTax?: boolean;
  interState?: boolean;
  roundToRupee?: boolean;
};

export type PricedLine = {
  /** quantity × unit price, before any discount */
  grossPaise: Paise;
  /** line discount + this line's share of the coupon */
  discountPaise: Paise;
  /** amount the customer pays for this line (incl. GST) */
  lineTotalPaise: Paise;
  /** value before GST */
  taxablePaise: Paise;
  taxPaise: Paise;
};

export type CouponResult =
  | { applied: true; code: string; discountPaise: Paise }
  | { applied: false; code: string; reason: 'below_minimum' | 'no_items'; shortfallPaise: Paise };

export type PriceResult = {
  lines: PricedLine[];
  /** items after line discounts, before coupon */
  subtotalPaise: Paise;
  /** coupon discount only */
  discountPaise: Paise;
  coupon: CouponResult | null;
  deliveryFeePaise: Paise;
  packagingFeePaise: Paise;
  taxPaise: Paise;
  cgstPaise: Paise;
  sgstPaise: Paise;
  igstPaise: Paise;
  roundOffPaise: Paise;
  totalPaise: Paise;
};

const assertInt = (n: number, name: string, min = 0) => {
  if (!Number.isInteger(n) || n < min) throw new RangeError(`${name} must be an integer ≥ ${min}`);
};

/** GST contained in a tax-inclusive amount. */
export const taxFromInclusive = (amountPaise: Paise, rateBps: number): Paise =>
  rateBps === 0 ? 0 : Math.round((amountPaise * rateBps) / (10_000 + rateBps));

/** GST added on top of a tax-exclusive amount. */
export const taxOnExclusive = (amountPaise: Paise, rateBps: number): Paise =>
  Math.round((amountPaise * rateBps) / 10_000);

/** Coupon value for a given item subtotal (after line discounts). */
export function evaluateCoupon(coupon: CouponRule, subtotalPaise: Paise): CouponResult {
  const min = coupon.minOrderPaise ?? 0;
  if (subtotalPaise <= 0)
    return { applied: false, code: coupon.code, reason: 'no_items', shortfallPaise: min };
  if (subtotalPaise < min) {
    return {
      applied: false,
      code: coupon.code,
      reason: 'below_minimum',
      shortfallPaise: min - subtotalPaise,
    };
  }
  let off =
    coupon.type === 'flat' ? coupon.value : Math.floor((subtotalPaise * coupon.value) / 10_000);
  if (coupon.maxDiscountPaise != null) off = Math.min(off, coupon.maxDiscountPaise);
  off = Math.max(0, Math.min(off, subtotalPaise));
  return { applied: true, code: coupon.code, discountPaise: off };
}

/** Splits `total` across `weights` proportionally; parts are integers that sum to `total`. */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0 || total === 0) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const parts = raw.map(Math.floor);
  let left = total - parts.reduce((a, b) => a + b, 0);
  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    parts[i]! += 1;
    left -= 1;
  }
  return parts;
}

export function priceOrder(input: PriceInput): PriceResult {
  const inclusive = input.pricesIncludeTax ?? true;

  input.lines.forEach((l, i) => {
    assertInt(l.unitPricePaise, `lines[${i}].unitPricePaise`);
    assertInt(l.quantity, `lines[${i}].quantity`, 1);
    assertInt(l.taxRateBps, `lines[${i}].taxRateBps`);
    assertInt(l.discountPaise ?? 0, `lines[${i}].discountPaise`);
  });

  const gross = input.lines.map((l) => l.unitPricePaise * l.quantity);
  const afterLineDiscount = input.lines.map((l, i) =>
    Math.max(0, gross[i]! - Math.min(l.discountPaise ?? 0, gross[i]!)),
  );
  const subtotal = afterLineDiscount.reduce((a, b) => a + b, 0);

  const coupon = input.coupon ? evaluateCoupon(input.coupon, subtotal) : null;
  const couponOff = coupon?.applied ? coupon.discountPaise : 0;
  const couponShares = allocate(couponOff, afterLineDiscount);

  const lines: PricedLine[] = input.lines.map((l, i) => {
    const net = afterLineDiscount[i]! - couponShares[i]!;
    const tax = inclusive ? taxFromInclusive(net, l.taxRateBps) : taxOnExclusive(net, l.taxRateBps);
    return {
      grossPaise: gross[i]!,
      discountPaise: gross[i]! - net,
      lineTotalPaise: inclusive ? net : net + tax,
      taxablePaise: inclusive ? net - tax : net,
      taxPaise: tax,
    };
  });

  const fee = (f?: PriceFeeInput) => {
    if (!f) return { total: 0, tax: 0 };
    assertInt(f.amountPaise, 'fee.amountPaise');
    const rate = f.taxRateBps ?? 0;
    const tax = inclusive
      ? taxFromInclusive(f.amountPaise, rate)
      : taxOnExclusive(f.amountPaise, rate);
    return { total: inclusive ? f.amountPaise : f.amountPaise + tax, tax };
  };
  const delivery = fee(input.deliveryFee);
  const packaging = fee(input.packagingFee);

  const taxPaise = lines.reduce((a, l) => a + l.taxPaise, 0) + delivery.tax + packaging.tax;
  const interState = input.interState ?? false;
  const cgstPaise = interState ? 0 : Math.floor(taxPaise / 2);
  const sgstPaise = interState ? 0 : taxPaise - cgstPaise;
  const igstPaise = interState ? taxPaise : 0;

  const raw = lines.reduce((a, l) => a + l.lineTotalPaise, 0) + delivery.total + packaging.total;
  const rounded = input.roundToRupee ? Math.round(raw / 100) * 100 : raw;

  return {
    lines,
    subtotalPaise: subtotal,
    discountPaise: couponOff,
    coupon,
    deliveryFeePaise: delivery.total,
    packagingFeePaise: packaging.total,
    taxPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    roundOffPaise: rounded - raw,
    totalPaise: rounded,
  };
}
