import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  couponBlock,
  evaluateCoupon,
  formatINR,
  type Coupon,
  type CouponCheck,
  type CouponInputSchema,
} from '@kfe/shared';
import { Prisma, type Coupon as CouponRow } from '@kfe/db';
import type { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service.js';
import { normalizePhone } from '../orders/orders.service.js';

type Tx = Prisma.TransactionClient;
type CouponData = z.output<typeof CouponInputSchema>;

/**
 * Finds a coupon by code and says whether it can be used now (and by this customer).
 * Used by order creation and by the Quick bill preview so both give the same answer.
 */
export async function findUsableCoupon(
  tx: Tx,
  storeId: string,
  code: string,
  customerId: string | null,
  now = new Date(),
): Promise<{ coupon: CouponRow | null; problem: { code: string; message: string } | null }> {
  const coupon = await tx.coupon.findUnique({
    where: { storeId_code: { storeId, code: code.trim().toUpperCase() } },
  });
  if (!coupon)
    return {
      coupon: null,
      problem: { code: 'coupon_invalid', message: `There is no coupon ${code.toUpperCase()}.` },
    };
  const block = couponBlock(coupon, now);
  if (block) return { coupon, problem: block };
  if (coupon.perCustomerLimit !== null && customerId) {
    const used = await tx.order.count({
      where: { couponId: coupon.id, customerId, status: { not: 'cancelled' } },
    });
    if (used >= coupon.perCustomerLimit) {
      return {
        coupon,
        problem: {
          code: 'coupon_limit',
          message:
            coupon.perCustomerLimit === 1
              ? `This customer has already used ${coupon.code}.`
              : `This customer has used ${coupon.code} ${used} times (limit ${coupon.perCustomerLimit}).`,
        },
      };
    }
  }
  return { coupon, problem: null };
}

/**
 * Counts one use. The limit check is part of the update so two bills saved at the same
 * moment can't both take the last use.
 */
export async function takeCouponUse(tx: Tx, coupon: CouponRow) {
  const took = await tx.$executeRaw`
    UPDATE coupons SET used_count = used_count + 1, updated_at = now()
    WHERE id = ${coupon.id}::uuid AND (total_limit IS NULL OR used_count < total_limit)`;
  if (took === 0) {
    throw new BadRequestException({
      code: 'coupon_used_up',
      message: `Coupon ${coupon.code} has been fully used.`,
    });
  }
}

/** Gives a use back when an order with this coupon is cancelled. */
export async function returnCouponUse(tx: Tx, couponId: string) {
  await tx.$executeRaw`
    UPDATE coupons SET used_count = greatest(used_count - 1, 0), updated_at = now()
    WHERE id = ${couponId}::uuid`;
}

type StatsRow = {
  coupon_id: string;
  orders: bigint;
  discount: bigint | null;
  sales: bigint | null;
};

@Injectable()
export class CouponsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(storeId: string): Promise<Coupon[]> {
    const [rows, stats] = await Promise.all([
      this.prisma.db.coupon.findMany({ where: { storeId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.db.$queryRaw<StatsRow[]>`
        SELECT coupon_id, count(*) AS orders, sum(discount_paise) AS discount,
               sum(total_paise) AS sales
        FROM orders
        WHERE store_id = ${storeId}::uuid AND coupon_id IS NOT NULL AND status <> 'cancelled'
        GROUP BY coupon_id`,
    ]);
    const byId = new Map(stats.map((s) => [s.coupon_id, s]));
    return rows.map((c) => this.toCoupon(c, byId.get(c.id)));
  }

  async create(storeId: string, body: CouponData): Promise<Coupon> {
    try {
      const c = await this.prisma.db.coupon.create({ data: { storeId, ...this.data(body) } });
      return this.toCoupon(c);
    } catch (e) {
      throw this.duplicate(e, body.code);
    }
  }

  async update(storeId: string, id: string, body: CouponData): Promise<Coupon> {
    const existing = await this.prisma.db.coupon.findFirst({
      where: { id, storeId },
      select: { id: true },
    });
    if (!existing)
      throw new NotFoundException({ code: 'coupon_not_found', message: 'Coupon not found.' });
    try {
      await this.prisma.db.coupon.update({ where: { id }, data: this.data(body) });
    } catch (e) {
      throw this.duplicate(e, body.code);
    }
    return (await this.list(storeId)).find((c) => c.id === id)!;
  }

  /** Quick bill: would this code work on a bill of `subtotal` for this phone number? */
  async check(
    storeId: string,
    q: { code: string; subtotal: number; phone?: string | undefined },
  ): Promise<CouponCheck> {
    const customer = q.phone
      ? await this.prisma.db.customer.findUnique({
          where: { storeId_phone: { storeId, phone: normalizePhone(q.phone) } },
          select: { id: true },
        })
      : null;
    const { coupon, problem } = await findUsableCoupon(
      this.prisma.db as unknown as Tx,
      storeId,
      q.code,
      customer?.id ?? null,
    );
    if (!coupon || problem) return { ok: false, message: problem!.message, rule: null };
    const rule = {
      code: coupon.code,
      type: coupon.type,
      value: coupon.value,
      maxDiscountPaise: coupon.maxDiscountPaise,
      minOrderPaise: coupon.minOrderPaise,
    };
    const result = evaluateCoupon(rule, q.subtotal);
    if (!result.applied) {
      return {
        ok: false,
        message:
          result.reason === 'no_items'
            ? 'Add dishes first.'
            : `Add ${formatINR(result.shortfallPaise)} more to use ${coupon.code}.`,
        rule,
      };
    }
    return { ok: true, message: `${formatINR(result.discountPaise)} off`, rule };
  }

  private data(b: CouponData) {
    return {
      code: b.code,
      type: b.type,
      value: b.value,
      // A cap only makes sense on percentage coupons.
      maxDiscountPaise: b.type === 'percent' ? b.maxDiscountPaise : null,
      minOrderPaise: b.minOrderPaise,
      perCustomerLimit: b.perCustomerLimit,
      totalLimit: b.totalLimit,
      startsAt: b.startsAt ? new Date(b.startsAt) : null,
      endsAt: b.endsAt ? new Date(b.endsAt) : null,
      active: b.active,
    };
  }

  private duplicate(e: unknown, code: string) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      return new ConflictException({
        code: 'coupon_exists',
        message: `There is already a coupon called ${code}.`,
        details: [{ path: 'code', message: 'Already used by another coupon' }],
      });
    }
    return e;
  }

  private toCoupon(c: CouponRow, s?: StatsRow): Coupon {
    return {
      id: c.id,
      code: c.code,
      type: c.type,
      value: c.value,
      maxDiscountPaise: c.maxDiscountPaise,
      minOrderPaise: c.minOrderPaise,
      perCustomerLimit: c.perCustomerLimit,
      totalLimit: c.totalLimit,
      usedCount: c.usedCount,
      startsAt: c.startsAt?.toISOString() ?? null,
      endsAt: c.endsAt?.toISOString() ?? null,
      active: c.active,
      createdAt: c.createdAt.toISOString(),
      orders: Number(s?.orders ?? 0),
      discountGivenPaise: Number(s?.discount ?? 0),
      salesPaise: Number(s?.sales ?? 0),
    };
  }
}
