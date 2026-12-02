import { describe, expect, it } from 'vitest';
import {
  CouponInputSchema,
  couponBlock,
  couponStatus,
  describeCoupon,
  type CouponLike,
} from './coupons.js';

const base: CouponLike = {
  code: 'KFE100',
  type: 'flat',
  value: 10_000,
  maxDiscountPaise: null,
  minOrderPaise: 50_000,
  totalLimit: null,
  usedCount: 0,
  startsAt: null,
  endsAt: null,
  active: true,
};
const now = new Date('2026-12-02T10:00:00Z');

describe('coupons', () => {
  it('works out the status in priority order', () => {
    expect(couponStatus(base, now)).toBe('live');
    expect(couponStatus({ ...base, active: false, endsAt: '2026-01-01T00:00:00Z' }, now)).toBe(
      'paused',
    );
    expect(couponStatus({ ...base, endsAt: '2026-12-02T09:59:00Z' }, now)).toBe('expired');
    expect(couponStatus({ ...base, totalLimit: 5, usedCount: 5 }, now)).toBe('used_up');
    expect(couponStatus({ ...base, startsAt: '2026-12-03T00:00:00Z' }, now)).toBe('scheduled');
  });

  it('explains why a coupon is blocked', () => {
    expect(couponBlock(base, now)).toBeNull();
    expect(couponBlock({ ...base, totalLimit: 1, usedCount: 1 }, now)?.code).toBe('coupon_used_up');
    expect(couponBlock({ ...base, active: false }, now)?.message).toBe('Coupon KFE100 is paused.');
    expect(couponBlock({ ...base, endsAt: '2026-12-01T00:00:00Z' }, now)?.message).toContain(
      'ended',
    );
    expect(couponBlock({ ...base, startsAt: '2026-12-09T00:00:00Z' }, now)?.message).toContain(
      "hasn't started",
    );
  });

  it('describes offers in plain words', () => {
    expect(describeCoupon(base)).toBe('₹100 off on ₹500+');
    expect(
      describeCoupon({ type: 'percent', value: 1000, maxDiscountPaise: 15_000, minOrderPaise: 0 }),
    ).toBe('10% off up to ₹150');
  });

  it('validates new coupons', () => {
    expect(
      CouponInputSchema.parse({ code: ' welcome50 ', type: 'flat', value: 5000 }),
    ).toMatchObject({ code: 'WELCOME50', minOrderPaise: 0, totalLimit: null, active: true });
    const bad = CouponInputSchema.safeParse({
      code: 'NO SPACES',
      type: 'percent',
      value: 12_000,
    });
    expect(bad.success).toBe(false);
    expect(
      CouponInputSchema.safeParse({
        code: 'BIG',
        type: 'flat',
        value: 60_000,
        minOrderPaise: 50_000,
      }).success,
    ).toBe(false);
    expect(
      CouponInputSchema.safeParse({
        code: 'DATES',
        type: 'flat',
        value: 100,
        startsAt: '2026-12-05T00:00:00+05:30',
        endsAt: '2026-12-04T00:00:00+05:30',
      }).error?.issues[0]?.path,
    ).toEqual(['endsAt']);
  });
});
