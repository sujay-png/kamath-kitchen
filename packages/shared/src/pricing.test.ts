import { describe, expect, it } from 'vitest';
import {
  allocate,
  evaluateCoupon,
  priceOrder,
  taxFromInclusive,
  taxOnExclusive,
  type CouponRule,
} from './pricing.js';

const KFE100: CouponRule = { code: 'KFE100', type: 'flat', value: 10_000, minOrderPaise: 50_000 };

describe('tax helpers', () => {
  it('extracts GST from inclusive prices', () => {
    expect(taxFromInclusive(10_500, 500)).toBe(500); // ₹105 incl. 5% → ₹5 GST
    expect(taxFromInclusive(6_500, 500)).toBe(310); // ₹65 → ₹3.095 → ₹3.10
    expect(taxFromInclusive(6_500, 0)).toBe(0);
  });
  it('adds GST to exclusive prices', () => {
    expect(taxOnExclusive(10_000, 500)).toBe(500);
    expect(taxOnExclusive(6_190, 1800)).toBe(1114);
  });
});

describe('allocate', () => {
  it('splits exactly, largest remainder first', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(10_000, [13_000, 20_000, 2_500])).toEqual([3662, 5634, 704]);
    expect(allocate(7, [0, 0])).toEqual([0, 0]);
    expect(allocate(0, [5, 5])).toEqual([0, 0]);
  });
  it('always sums to the total', () => {
    for (const total of [1, 99, 12_345]) {
      const parts = allocate(total, [3, 7, 11, 13]);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
    }
  });
});

describe('evaluateCoupon', () => {
  it('applies a flat coupon above the minimum', () => {
    expect(evaluateCoupon(KFE100, 60_000)).toEqual({
      applied: true,
      code: 'KFE100',
      discountPaise: 10_000,
    });
  });
  it('reports the shortfall below the minimum', () => {
    expect(evaluateCoupon(KFE100, 33_000)).toEqual({
      applied: false,
      code: 'KFE100',
      reason: 'below_minimum',
      shortfallPaise: 17_000,
    });
  });
  it('refuses an empty cart', () => {
    expect(evaluateCoupon(KFE100, 0)).toMatchObject({ applied: false, reason: 'no_items' });
  });
  it('caps percent coupons and never exceeds the subtotal', () => {
    const tenPct: CouponRule = {
      code: 'TEN',
      type: 'percent',
      value: 1000,
      maxDiscountPaise: 5_000,
    };
    expect(evaluateCoupon(tenPct, 30_000)).toMatchObject({ discountPaise: 3_000 });
    expect(evaluateCoupon(tenPct, 90_000)).toMatchObject({ discountPaise: 5_000 });
    const huge: CouponRule = { code: 'BIG', type: 'flat', value: 99_999 };
    expect(evaluateCoupon(huge, 4_000)).toMatchObject({ discountPaise: 4_000 });
  });
});

describe('priceOrder', () => {
  it('prices a simple inclusive order (real menu)', () => {
    // 2× Masala Dosa ₹65 + 1× Akki Rawa Idly ₹45 + ₹30 delivery
    const r = priceOrder({
      lines: [
        { unitPricePaise: 6_500, quantity: 2, taxRateBps: 500 },
        { unitPricePaise: 4_500, quantity: 1, taxRateBps: 500 },
      ],
      deliveryFee: { amountPaise: 3_000 },
    });
    expect(r.subtotalPaise).toBe(17_500);
    expect(r.totalPaise).toBe(20_500);
    expect(r.lines.map((l) => l.taxPaise)).toEqual([619, 214]);
    expect(r.taxPaise).toBe(833);
    expect(r.cgstPaise + r.sgstPaise).toBe(833);
    expect(r.cgstPaise).toBe(416);
    expect(r.igstPaise).toBe(0);
    expect(r.lines[0]).toEqual({
      grossPaise: 13_000,
      discountPaise: 0,
      lineTotalPaise: 13_000,
      taxablePaise: 12_381,
      taxPaise: 619,
    });
    expect(r.coupon).toBeNull();
    expect(r.roundOffPaise).toBe(0);
  });

  it('spreads a coupon across lines and taxes the discounted value', () => {
    const r = priceOrder({
      lines: [
        { unitPricePaise: 20_000, quantity: 2, taxRateBps: 500 }, // Cheppi Kheeri 1 kg ×2
        { unitPricePaise: 12_000, quantity: 1, taxRateBps: 500 },
      ],
      coupon: KFE100,
    });
    expect(r.subtotalPaise).toBe(52_000);
    expect(r.discountPaise).toBe(10_000);
    expect(r.lines.map((l) => l.discountPaise)).toEqual([7_692, 2_308]);
    expect(r.totalPaise).toBe(42_000);
    expect(r.taxPaise).toBe(taxFromInclusive(32_308, 500) + taxFromInclusive(9_692, 500));
    expect(r.coupon).toEqual({ applied: true, code: 'KFE100', discountPaise: 10_000 });
  });

  it('keeps the coupon off when below the minimum', () => {
    const r = priceOrder({
      lines: [{ unitPricePaise: 6_500, quantity: 1, taxRateBps: 500 }],
      coupon: KFE100,
    });
    expect(r.discountPaise).toBe(0);
    expect(r.coupon).toMatchObject({ applied: false, shortfallPaise: 43_500 });
    expect(r.totalPaise).toBe(6_500);
  });

  it('applies line discounts before the coupon minimum check', () => {
    const r = priceOrder({
      lines: [{ unitPricePaise: 55_000, quantity: 1, taxRateBps: 500, discountPaise: 10_000 }],
      coupon: KFE100,
    });
    expect(r.subtotalPaise).toBe(45_000);
    expect(r.coupon).toMatchObject({ applied: false, reason: 'below_minimum' });
    expect(r.lines[0]!.discountPaise).toBe(10_000);
  });

  it('never lets a line discount go below zero', () => {
    const r = priceOrder({
      lines: [{ unitPricePaise: 1_000, quantity: 1, taxRateBps: 500, discountPaise: 5_000 }],
    });
    expect(r.lines[0]!.lineTotalPaise).toBe(0);
    expect(r.totalPaise).toBe(0);
  });

  it('adds GST on top for exclusive pricing', () => {
    const r = priceOrder({
      lines: [{ unitPricePaise: 10_000, quantity: 3, taxRateBps: 500 }],
      packagingFee: { amountPaise: 2_000, taxRateBps: 1800 },
      pricesIncludeTax: false,
    });
    expect(r.lines[0]).toMatchObject({
      taxablePaise: 30_000,
      taxPaise: 1_500,
      lineTotalPaise: 31_500,
    });
    expect(r.packagingFeePaise).toBe(2_360);
    expect(r.taxPaise).toBe(1_860);
    expect(r.totalPaise).toBe(33_860);
  });

  it('taxes fees inside inclusive totals when a fee rate is set', () => {
    const r = priceOrder({
      lines: [{ unitPricePaise: 10_000, quantity: 1, taxRateBps: 500 }],
      deliveryFee: { amountPaise: 3_000, taxRateBps: 1800 },
    });
    expect(r.deliveryFeePaise).toBe(3_000);
    expect(r.taxPaise).toBe(476 + 458);
  });

  it('uses IGST for inter-state supply', () => {
    const r = priceOrder({
      lines: [{ unitPricePaise: 10_500, quantity: 1, taxRateBps: 500 }],
      interState: true,
    });
    expect(r).toMatchObject({ igstPaise: 500, cgstPaise: 0, sgstPaise: 0 });
  });

  it('rounds to the nearest rupee with a visible round-off line', () => {
    const r = priceOrder({
      lines: [{ unitPricePaise: 24_950, quantity: 1, taxRateBps: 500 }],
      roundToRupee: true,
    });
    expect(r.totalPaise).toBe(25_000);
    expect(r.roundOffPaise).toBe(50);
    const down = priceOrder({
      lines: [{ unitPricePaise: 24_940, quantity: 1, taxRateBps: 500 }],
      roundToRupee: true,
    });
    expect(down.roundOffPaise).toBe(-40);
  });

  it('handles an empty order', () => {
    expect(priceOrder({ lines: [] }).totalPaise).toBe(0);
  });

  it('rejects non-integer or negative inputs', () => {
    expect(() =>
      priceOrder({ lines: [{ unitPricePaise: 65.5, quantity: 1, taxRateBps: 500 }] }),
    ).toThrow(RangeError);
    expect(() =>
      priceOrder({ lines: [{ unitPricePaise: 6_500, quantity: 0, taxRateBps: 500 }] }),
    ).toThrow(/quantity/);
    expect(() => priceOrder({ lines: [], deliveryFee: { amountPaise: -1 } })).toThrow(/fee/);
  });

  it('keeps every invariant on a mixed order', () => {
    const r = priceOrder({
      lines: [
        { unitPricePaise: 6_500, quantity: 3, taxRateBps: 500 },
        { unitPricePaise: 15_000, quantity: 2, taxRateBps: 500, discountPaise: 1_000 },
        { unitPricePaise: 6_000, quantity: 1, taxRateBps: 1200 },
      ],
      coupon: { code: 'PCT', type: 'percent', value: 1500 },
      deliveryFee: { amountPaise: 3_000 },
      roundToRupee: true,
    });
    const lineSum = r.lines.reduce((a, l) => a + l.lineTotalPaise, 0);
    expect(lineSum).toBe(r.subtotalPaise - r.discountPaise);
    expect(r.totalPaise).toBe(lineSum + r.deliveryFeePaise + r.packagingFeePaise + r.roundOffPaise);
    expect(r.totalPaise % 100).toBe(0);
    for (const l of r.lines) expect(l.taxablePaise + l.taxPaise).toBe(l.lineTotalPaise);
  });
});
