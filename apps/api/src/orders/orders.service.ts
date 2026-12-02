import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  STATUS_TIMESTAMP,
  checkTransition,
  financialYear,
  formatINR,
  formatInvoiceNumber,
  priceOrder,
  readSettings,
  type CreateOrderSchema,
  type OrderActionInputSchema,
  type OrderDetail,
  type OrderList,
  type OrderListQuery,
  type OrderStatus,
  type OrderSummary,
  type RecordPaymentSchema,
  type RecordRefundSchema,
} from '@kfe/shared';
import type { z } from 'zod';
import type { StaffPrincipal } from '../auth/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { rememberAddress } from '../customers/customers.service.js';

type CreateData = z.output<typeof CreateOrderSchema>;
type ActionData = z.output<typeof OrderActionInputSchema>;
type PaymentData = z.output<typeof RecordPaymentSchema>;
type RefundData = z.output<typeof RecordRefundSchema>;
type Tx = Parameters<Parameters<PrismaService['db']['$transaction']>[0]>[0];

const ACTIVE: OrderStatus[] = ['new', 'preparing', 'ready', 'out_for_delivery'];
const IST_MS = 330 * 60_000;

/** Start (UTC) of the IST calendar day containing `d`, or of a YYYY-MM-DD IST date. */
export function istDayStart(d: Date | string): Date {
  if (typeof d === 'string') return new Date(Date.parse(`${d}T00:00:00Z`) - IST_MS);
  const ist = new Date(d.getTime() + IST_MS);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - IST_MS);
}

/** "98450 12345" → "+919845012345"; keeps an explicit country code. */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (raw.trim().startsWith('+')) return `+${digits}`;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return `+${digits}`;
}

export const summarySelect = {
  id: true,
  number: true,
  channel: true,
  fulfilment: true,
  status: true,
  paymentStatus: true,
  paymentMode: true,
  guestName: true,
  guestPhone: true,
  addressSnapshot: true,
  totalPaise: true,
  amountPaidPaise: true,
  refundedPaise: true,
  riderName: true,
  invoiceNumber: true,
  placedAt: true,
  acceptedAt: true,
  readyAt: true,
  dispatchedAt: true,
  completedAt: true,
  cancelledAt: true,
  customer: { select: { name: true, phone: true } },
  items: {
    select: { productName: true, variantName: true, quantity: true },
    orderBy: { position: 'asc' },
  },
} as const;

export type SummaryRow = {
  id: string;
  number: number;
  channel: OrderSummary['channel'];
  fulfilment: OrderSummary['fulfilment'];
  status: OrderStatus;
  paymentStatus: OrderSummary['paymentStatus'];
  paymentMode: OrderSummary['paymentMode'];
  guestName: string | null;
  guestPhone: string | null;
  addressSnapshot: unknown;
  totalPaise: number;
  amountPaidPaise: number;
  refundedPaise: number;
  riderName: string | null;
  invoiceNumber: string | null;
  placedAt: Date;
  acceptedAt: Date | null;
  readyAt: Date | null;
  dispatchedAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  customer: { name: string | null; phone: string } | null;
  items: { productName: string; variantName: string | null; quantity: number }[];
};

function statusSince(r: SummaryRow): Date {
  const col = STATUS_TIMESTAMP[r.status];
  return (col && r[col]) || r.placedAt;
}

export const toSummary = (r: SummaryRow): OrderSummary => {
  const addr = (r.addressSnapshot ?? null) as { area?: string } | null;
  return {
    id: r.id,
    number: r.number,
    channel: r.channel,
    fulfilment: r.fulfilment,
    status: r.status,
    paymentStatus: r.paymentStatus,
    paymentMode: r.paymentMode,
    customerName: r.customer?.name ?? r.guestName,
    customerPhone: r.customer?.phone ?? r.guestPhone,
    area: addr?.area ?? null,
    items: r.items.map((i) => ({
      name: i.productName,
      variantName: i.variantName,
      quantity: i.quantity,
    })),
    totalPaise: r.totalPaise,
    // A cancelled order owes nothing; money taken for it is a refund, not a due.
    amountDuePaise: r.status === 'cancelled' ? 0 : Math.max(0, r.totalPaise - r.amountPaidPaise),
    riderName: r.riderName,
    invoiceNumber: r.invoiceNumber,
    placedAt: r.placedAt.toISOString(),
    statusSince: statusSince(r).toISOString(),
  };
};

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Read ────────────────────────────────────────────

  async list(storeId: string, q: OrderListQuery, now = new Date()): Promise<OrderList> {
    const today = istDayStart(now);
    const where =
      q.view === 'board'
        ? {
            storeId,
            OR: [{ status: { in: ACTIVE } }, { placedAt: { gte: today } }],
          }
        : {
            storeId,
            placedAt: {
              gte: q.date ? istDayStart(q.date) : today,
              lt: new Date((q.date ? istDayStart(q.date) : today).getTime() + 86_400_000),
            },
          };

    const search = q.q?.trim();
    const searchWhere = search
      ? /^\d{1,7}$/.test(search)
        ? { number: Number(search) }
        : {
            OR: [
              { guestName: { contains: search, mode: 'insensitive' as const } },
              { guestPhone: { contains: search } },
              { customer: { name: { contains: search, mode: 'insensitive' as const } } },
              { customer: { phone: { contains: search } } },
            ],
          }
      : {};

    const rows = await this.prisma.db.order.findMany({
      where: { AND: [where, searchWhere, q.status ? { status: q.status } : {}] },
      orderBy: { placedAt: q.view === 'board' ? 'asc' : 'desc' },
      take: 500,
      select: summarySelect,
    });
    const orders = (rows as SummaryRow[]).map(toSummary);
    const counts: Record<string, number> = {};
    for (const o of orders) counts[o.status] = (counts[o.status] ?? 0) + 1;
    return { orders, counts };
  }

  async detail(storeId: string, id: string): Promise<OrderDetail> {
    const r = await this.prisma.db.order.findFirst({
      where: { id, storeId },
      select: {
        ...summarySelect,
        customerNote: true,
        internalNote: true,
        cancelReason: true,
        riderPhone: true,
        couponCode: true,
        kotPrintedAt: true,
        subtotalPaise: true,
        discountPaise: true,
        deliveryFeePaise: true,
        packagingFeePaise: true,
        taxPaise: true,
        roundOffPaise: true,
        items: {
          orderBy: { position: 'asc' },
          select: {
            id: true,
            productName: true,
            variantName: true,
            quantity: true,
            unitPricePaise: true,
            lineTotalPaise: true,
            discountPaise: true,
            taxRateBps: true,
            hsnCode: true,
            note: true,
          },
        },
        payments: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            mode: true,
            amountPaise: true,
            provider: true,
            createdAt: true,
            receivedBy: { select: { name: true } },
          },
        },
        events: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            type: true,
            fromStatus: true,
            toStatus: true,
            actorLabel: true,
            payload: true,
            createdAt: true,
            actor: { select: { name: true } },
          },
        },
      },
    });
    if (!r) throw new NotFoundException({ code: 'order_not_found', message: 'Order not found.' });

    const summary = toSummary({ ...r, items: r.items } as unknown as SummaryRow);
    const addr = (r.addressSnapshot ?? null) as OrderDetail['address'];
    return {
      ...summary,
      address: addr,
      customerNote: r.customerNote,
      internalNote: r.internalNote,
      cancelReason: r.cancelReason,
      riderPhone: r.riderPhone,
      couponCode: r.couponCode,
      kotPrintedAt: r.kotPrintedAt?.toISOString() ?? null,
      lines: r.items.map((i) => ({
        id: i.id,
        name: i.productName,
        variantName: i.variantName,
        quantity: i.quantity,
        unitPricePaise: i.unitPricePaise,
        lineTotalPaise: i.lineTotalPaise,
        discountPaise: i.discountPaise,
        taxRateBps: i.taxRateBps,
        hsnCode: i.hsnCode,
        note: i.note,
      })),
      bill: {
        subtotalPaise: r.subtotalPaise,
        discountPaise: r.discountPaise,
        deliveryFeePaise: r.deliveryFeePaise,
        packagingFeePaise: r.packagingFeePaise,
        taxPaise: r.taxPaise,
        roundOffPaise: r.roundOffPaise,
        totalPaise: r.totalPaise,
        amountPaidPaise: r.amountPaidPaise,
        refundedPaise: r.refundedPaise,
        refundablePaise: Math.max(0, r.amountPaidPaise - r.refundedPaise),
      },
      payments: r.payments.map((p) => ({
        id: p.id,
        mode: p.mode,
        amountPaise: p.amountPaise,
        provider: p.provider,
        createdAt: p.createdAt.toISOString(),
        receivedBy: p.receivedBy?.name ?? null,
      })),
      events: r.events.map((e) => ({
        id: e.id,
        type: e.type,
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        actor: e.actor?.name ?? e.actorLabel,
        note: ((e.payload ?? {}) as { note?: string }).note ?? null,
        createdAt: e.createdAt.toISOString(),
      })),
    };
  }

  // ── Create (counter / phone) ────────────────────────

  async create(staff: StaffPrincipal, input: CreateData): Promise<OrderDetail> {
    const storeId = staff.storeId;
    const id = await this.prisma.db.$transaction(async (tx) => {
      const store = await tx.store.findUniqueOrThrow({
        where: { id: storeId },
        select: { invoicePrefix: true, isAcceptingOrders: true, settings: true },
      });
      const settings = readSettings(store.settings);
      if (input.fulfilment === 'delivery' && !settings.delivery.enabled) {
        throw new BadRequestException({
          code: 'delivery_off',
          message: 'Delivery is switched off in Settings.',
        });
      }
      if (
        input.fulfilment === 'pickup' &&
        input.channel !== 'counter' &&
        !settings.pickup.enabled
      ) {
        throw new BadRequestException({
          code: 'pickup_off',
          message: 'Pickup is switched off in Settings.',
        });
      }

      // 1. Dishes: must exist in this store, be on sale, and in stock.
      const ids = [...new Set(input.items.map((i) => i.variantId))];
      const variants = await tx.variant.findMany({
        where: { id: { in: ids }, product: { storeId } },
        select: {
          id: true,
          name: true,
          pricePaise: true,
          isAvailable: true,
          product: { select: { name: true, status: true, taxRateBps: true, hsnCode: true } },
        },
      });
      const byId = new Map(variants.map((v) => [v.id, v]));
      for (const item of input.items) {
        const v = byId.get(item.variantId);
        if (!v)
          throw new BadRequestException({
            code: 'dish_not_found',
            message: 'A dish in this bill no longer exists.',
          });
        if (!v.isAvailable || v.product.status === 'archived') {
          throw new ConflictException({
            code: 'sold_out',
            message: `${v.product.name}${v.name !== 'Regular' ? ` (${v.name})` : ''} is sold out.`,
          });
        }
      }
      for (const item of input.items) {
        const took = await tx.$executeRaw`
          UPDATE variants SET stock_qty = stock_qty - ${item.quantity}, updated_at = now()
          WHERE id = ${item.variantId}::uuid AND stock_qty IS NOT NULL AND stock_qty >= ${item.quantity}`;
        if (took === 0) {
          const left = await tx.variant.findUnique({
            where: { id: item.variantId },
            select: { stockQty: true },
          });
          if (left?.stockQty !== null && left?.stockQty !== undefined) {
            const v = byId.get(item.variantId)!;
            throw new ConflictException({
              code: 'out_of_stock',
              message: `Only ${left.stockQty} left of ${v.product.name}${v.name !== 'Regular' ? ` (${v.name})` : ''}.`,
            });
          }
        }
      }

      // 2. Customer (by phone).
      const phone = input.customer.phone ? normalizePhone(input.customer.phone) : undefined;
      const customer = phone
        ? await tx.customer.upsert({
            where: { storeId_phone: { storeId, phone } },
            update: input.customer.name ? { name: input.customer.name } : {},
            create: {
              storeId,
              phone,
              name: input.customer.name ?? null,
              source: input.channel === 'counter' ? 'counter' : 'manual',
            },
            select: { id: true },
          })
        : null;

      if (customer && input.address && input.fulfilment === 'delivery') {
        await rememberAddress(tx, customer.id, input.address);
      }

      // 3. Coupon.
      const coupon = input.couponCode
        ? await tx.coupon.findFirst({ where: { storeId, code: input.couponCode, active: true } })
        : null;
      if (input.couponCode) {
        const now = new Date();
        if (
          !coupon ||
          (coupon.startsAt && coupon.startsAt > now) ||
          (coupon.endsAt && coupon.endsAt < now)
        ) {
          throw new BadRequestException({
            code: 'coupon_invalid',
            message: `Coupon ${input.couponCode} is not valid.`,
          });
        }
        if (coupon.totalLimit !== null && coupon.usedCount >= coupon.totalLimit) {
          throw new BadRequestException({
            code: 'coupon_used_up',
            message: `Coupon ${coupon.code} has been fully used.`,
          });
        }
        if (coupon.perCustomerLimit !== null && customer) {
          const used = await tx.order.count({
            where: { couponId: coupon.id, customerId: customer.id, status: { not: 'cancelled' } },
          });
          if (used >= coupon.perCustomerLimit) {
            throw new BadRequestException({
              code: 'coupon_limit',
              message: `This customer has already used ${coupon.code}.`,
            });
          }
        }
      }

      // 4. Price (shared calculator, prices include GST).
      const lines = input.items.map((i) => {
        const v = byId.get(i.variantId)!;
        return {
          unitPricePaise: v.pricePaise,
          quantity: i.quantity,
          taxRateBps: v.product.taxRateBps,
        };
      });
      const priced = priceOrder({
        lines,
        deliveryFee:
          input.fulfilment === 'delivery' ? { amountPaise: input.deliveryFeePaise } : undefined,
        coupon: coupon
          ? {
              code: coupon.code,
              type: coupon.type,
              value: coupon.value,
              maxDiscountPaise: coupon.maxDiscountPaise,
              minOrderPaise: coupon.minOrderPaise,
            }
          : null,
        roundToRupee: settings.billing.roundToRupee,
      });
      if (
        input.fulfilment === 'delivery' &&
        settings.delivery.minOrderPaise > 0 &&
        priced.subtotalPaise < settings.delivery.minOrderPaise
      ) {
        throw new BadRequestException({
          code: 'below_minimum',
          message: `Delivery orders need at least ${formatINR(settings.delivery.minOrderPaise)} of items.`,
        });
      }
      if (priced.coupon && !priced.coupon.applied) {
        throw new BadRequestException({
          code: 'coupon_minimum',
          message: `${priced.coupon.code} needs ${formatINR(priced.coupon.shortfallPaise)} more on the bill.`,
        });
      }

      // 5. Numbers.
      const number = await nextCounter(tx, storeId, 'order');
      const now = new Date();
      const startPreparing = input.startPreparing;
      const invoiceNumber = startPreparing
        ? await nextInvoice(tx, storeId, store.invoicePrefix, now)
        : null;
      const paid = input.payment ? priced.totalPaise : 0;

      const order = await tx.order.create({
        data: {
          storeId,
          number,
          channel: input.channel,
          fulfilment: input.fulfilment,
          status: startPreparing ? 'preparing' : 'new',
          paymentStatus:
            paid >= priced.totalPaise && priced.totalPaise > 0
              ? 'paid'
              : paid > 0
                ? 'partially_paid'
                : 'unpaid',
          paymentMode: input.payment?.mode ?? (input.fulfilment === 'delivery' ? 'cod' : null),
          customerId: customer?.id ?? null,
          guestName: input.customer.name ?? null,
          guestPhone: phone ?? null,
          addressSnapshot: input.address ? { ...input.address } : undefined,
          subtotalPaise: priced.subtotalPaise,
          discountPaise: priced.discountPaise,
          deliveryFeePaise: priced.deliveryFeePaise,
          packagingFeePaise: priced.packagingFeePaise,
          taxPaise: priced.taxPaise,
          roundOffPaise: priced.roundOffPaise,
          totalPaise: priced.totalPaise,
          amountPaidPaise: paid,
          couponId: coupon?.id ?? null,
          couponCode: coupon?.code ?? null,
          customerNote: input.note ?? null,
          invoiceNumber,
          invoiceIssuedAt: invoiceNumber ? now : null,
          placedAt: now,
          acceptedAt: startPreparing ? now : null,
          items: {
            create: input.items.map((i, idx) => {
              const v = byId.get(i.variantId)!;
              const p = priced.lines[idx]!;
              return {
                variantId: v.id,
                productName: v.product.name,
                variantName: v.name === 'Regular' ? null : v.name,
                quantity: i.quantity,
                unitPricePaise: v.pricePaise,
                taxRateBps: v.product.taxRateBps,
                hsnCode: v.product.hsnCode,
                discountPaise: p.discountPaise,
                lineTotalPaise: p.lineTotalPaise,
                position: idx,
                note: i.note ?? null,
              };
            }),
          },
          events: {
            create: [
              {
                type: 'created',
                toStatus: 'new',
                actorId: staff.staffId,
                payload: { channel: input.channel },
              },
              ...(startPreparing
                ? [
                    {
                      type: 'status_changed' as const,
                      fromStatus: 'new' as const,
                      toStatus: 'preparing' as const,
                      actorId: staff.staffId,
                    },
                  ]
                : []),
              ...(paid
                ? [
                    {
                      type: 'payment_recorded' as const,
                      actorId: staff.staffId,
                      payload: {
                        amountPaise: paid,
                        mode: input.payment!.mode,
                        note: `${formatINR(paid)} by ${input.payment!.mode.toUpperCase()}`,
                      },
                    },
                  ]
                : []),
            ],
          },
          payments: paid
            ? {
                create: {
                  mode: input.payment!.mode,
                  amountPaise: paid,
                  receivedById: staff.staffId,
                },
              }
            : undefined,
        },
        select: { id: true },
      });
      if (coupon)
        await tx.coupon.update({ where: { id: coupon.id }, data: { usedCount: { increment: 1 } } });
      void store.isAcceptingOrders; // counter/phone orders are allowed even when the website is paused
      return order.id;
    });
    return this.detail(storeId, id);
  }

  // ── Actions ─────────────────────────────────────────

  async act(staff: StaffPrincipal, id: string, input: ActionData): Promise<OrderDetail> {
    if (input.action === 'cancel' && !['owner', 'manager', 'cashier'].includes(staff.role)) {
      throw new ForbiddenException({
        code: 'forbidden_role',
        message: 'Only managers and cashiers can cancel orders.',
      });
    }
    if (input.action === 'cancel' && !input.reason) {
      throw new BadRequestException({
        code: 'reason_required',
        message: 'Give a reason for cancelling.',
      });
    }

    await this.prisma.db.$transaction(async (tx) => {
      const o = await tx.order.findFirst({
        where: { id, storeId: staff.storeId },
        select: {
          id: true,
          status: true,
          fulfilment: true,
          invoiceNumber: true,
          totalPaise: true,
          amountPaidPaise: true,
          items: { select: { variantId: true, quantity: true } },
          store: { select: { invoicePrefix: true } },
        },
      });
      if (!o) throw new NotFoundException({ code: 'order_not_found', message: 'Order not found.' });

      const check = checkTransition(o, input.action);
      if (!check.ok) {
        throw new ConflictException({
          code: check.reason === 'wrong_status' ? 'already_moved' : 'wrong_fulfilment',
          message:
            check.reason === 'wrong_status'
              ? 'This order has already moved on. The board will refresh.'
              : 'This step does not apply to this kind of order.',
        });
      }

      const now = new Date();
      const stamp = STATUS_TIMESTAMP[check.to];
      const data: Record<string, unknown> = {
        status: check.to,
        ...(stamp ? { [stamp]: now } : {}),
      };

      if (input.action === 'accept' && !o.invoiceNumber) {
        data['invoiceNumber'] = await nextInvoice(tx, staff.storeId, o.store.invoicePrefix, now);
        data['invoiceIssuedAt'] = now;
      }
      if (input.action === 'dispatch' && input.rider) {
        data['riderName'] = input.rider.name;
        data['riderPhone'] = input.rider.phone ? normalizePhone(input.rider.phone) : null;
      }
      if (input.action === 'cancel') data['cancelReason'] = input.reason;

      // Optimistic lock: only move if nobody else moved it first.
      const moved = await tx.order.updateMany({ where: { id, status: o.status }, data });
      if (moved.count === 0) {
        throw new ConflictException({
          code: 'already_moved',
          message: 'This order has already moved on. The board will refresh.',
        });
      }

      const due = o.totalPaise - o.amountPaidPaise;
      await tx.orderEvent.create({
        data: {
          orderId: id,
          type: 'status_changed',
          fromStatus: o.status,
          toStatus: check.to,
          actorId: staff.staffId,
          payload: {
            ...(input.reason ? { note: input.reason } : {}),
            ...(input.rider ? { note: `Rider: ${input.rider.name}` } : {}),
            ...(input.action === 'cancel' && o.amountPaidPaise > 0
              ? { refundDuePaise: o.amountPaidPaise }
              : {}),
          },
        },
      });

      if (input.action === 'cancel') {
        for (const it of o.items) {
          if (!it.variantId) continue;
          await tx.$executeRaw`
            UPDATE variants SET stock_qty = stock_qty + ${it.quantity}, updated_at = now()
            WHERE id = ${it.variantId}::uuid AND stock_qty IS NOT NULL`;
        }
      }

      if (
        (input.action === 'deliver' || input.action === 'hand_over') &&
        input.collected &&
        due > 0
      ) {
        await this.addPayment(
          tx,
          staff,
          id,
          { mode: input.collected.mode, amountPaise: due },
          o.totalPaise,
          o.amountPaidPaise,
        );
      }
    });
    return this.detail(staff.storeId, id);
  }

  /** Logs a print in the order timeline; the first kitchen ticket also stamps kotPrintedAt. */
  async markPrinted(
    staff: StaffPrincipal,
    id: string,
    kind: 'kot' | 'receipt' | 'invoice',
  ): Promise<void> {
    const o = await this.prisma.db.order.findFirst({
      where: { id, storeId: staff.storeId },
      select: { id: true, kotPrintedAt: true },
    });
    if (!o) throw new NotFoundException({ code: 'order_not_found', message: 'Order not found.' });
    const label = {
      kot: 'Kitchen ticket printed',
      receipt: 'Receipt printed',
      invoice: 'Invoice printed',
    }[kind];
    await this.prisma.db.$transaction([
      ...(kind === 'kot' && !o.kotPrintedAt
        ? [this.prisma.db.order.update({ where: { id }, data: { kotPrintedAt: new Date() } })]
        : []),
      this.prisma.db.orderEvent.create({
        data: {
          orderId: id,
          type: 'printed',
          actorId: staff.staffId,
          payload: { kind, note: label },
        },
      }),
    ]);
  }

  async recordPayment(staff: StaffPrincipal, id: string, input: PaymentData): Promise<OrderDetail> {
    await this.prisma.db.$transaction(async (tx) => {
      const o = await tx.order.findFirst({
        where: { id, storeId: staff.storeId },
        select: { status: true, totalPaise: true, amountPaidPaise: true },
      });
      if (!o) throw new NotFoundException({ code: 'order_not_found', message: 'Order not found.' });
      if (o.status === 'cancelled') {
        throw new ConflictException({
          code: 'order_cancelled',
          message: 'This order is cancelled.',
        });
      }
      const due = o.totalPaise - o.amountPaidPaise;
      if (due <= 0)
        throw new ConflictException({
          code: 'nothing_due',
          message: 'Nothing is due on this order.',
        });
      const amount = input.amountPaise ?? due;
      if (amount > due) {
        throw new BadRequestException({
          code: 'over_payment',
          message: `Only ${formatINR(due)} is due.`,
        });
      }
      await this.addPayment(
        tx,
        staff,
        id,
        { mode: input.mode, amountPaise: amount, note: input.note },
        o.totalPaise,
        o.amountPaidPaise,
      );
    });
    return this.detail(staff.storeId, id);
  }

  /**
   * Gives money back on a paid order: the whole amount after a cancel, or part of it as
   * goodwill on a finished order. Stored as a negative payment so cash-ups add up.
   */
  async recordRefund(staff: StaffPrincipal, id: string, input: RefundData): Promise<OrderDetail> {
    await this.prisma.db.$transaction(async (tx) => {
      const o = await tx.order.findFirst({
        where: { id, storeId: staff.storeId },
        select: { amountPaidPaise: true, refundedPaise: true },
      });
      if (!o) throw new NotFoundException({ code: 'order_not_found', message: 'Order not found.' });
      const refundable = o.amountPaidPaise - o.refundedPaise;
      if (refundable <= 0) {
        throw new ConflictException({
          code: 'nothing_to_refund',
          message: 'No money has been taken on this order, or it was already refunded.',
        });
      }
      const amount = input.amountPaise ?? refundable;
      if (amount > refundable) {
        throw new BadRequestException({
          code: 'over_refund',
          message: `At most ${formatINR(refundable)} can be refunded.`,
        });
      }
      // Lock on the refunded amount we read so two people can't refund the same money.
      const refunded = o.refundedPaise + amount;
      const moved = await tx.order.updateMany({
        where: { id, refundedPaise: o.refundedPaise },
        data: {
          refundedPaise: refunded,
          paymentStatus: refunded >= o.amountPaidPaise ? 'refunded' : 'partially_refunded',
        },
      });
      if (moved.count === 0) {
        throw new ConflictException({
          code: 'already_moved',
          message: 'Someone else just recorded a refund. Check the order again.',
        });
      }
      await tx.payment.create({
        data: {
          orderId: id,
          mode: input.mode,
          amountPaise: -amount,
          receivedById: staff.staffId,
          note: input.reason,
        },
      });
      await tx.orderEvent.create({
        data: {
          orderId: id,
          type: 'refund_recorded',
          actorId: staff.staffId,
          payload: {
            amountPaise: amount,
            mode: input.mode,
            note: `Refund ${formatINR(amount)} by ${input.mode.toUpperCase()} — ${input.reason}`,
          },
        },
      });
    });
    return this.detail(staff.storeId, id);
  }

  private async addPayment(
    tx: Tx,
    staff: StaffPrincipal,
    orderId: string,
    p: { mode: 'cash' | 'upi' | 'card'; amountPaise: number; note?: string | undefined },
    totalPaise: number,
    paidBefore: number,
  ): Promise<void> {
    const paid = paidBefore + p.amountPaise;
    await tx.payment.create({
      data: {
        orderId,
        mode: p.mode,
        amountPaise: p.amountPaise,
        receivedById: staff.staffId,
        note: p.note ?? null,
      },
    });
    await tx.order.update({
      where: { id: orderId },
      data: {
        amountPaidPaise: paid,
        paymentStatus: paid >= totalPaise ? 'paid' : 'partially_paid',
        paymentMode: p.mode,
      },
    });
    await tx.orderEvent.create({
      data: {
        orderId,
        type: 'payment_recorded',
        actorId: staff.staffId,
        payload: {
          amountPaise: p.amountPaise,
          mode: p.mode,
          note: `${formatINR(p.amountPaise)} by ${p.mode.toUpperCase()}`,
        },
      },
    });
  }
}

/** Atomically increments a per-store counter; gapless because it rolls back with the transaction. */
async function nextCounter(tx: Tx, storeId: string, key: string): Promise<number> {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO store_counters (store_id, key, value) VALUES (${storeId}::uuid, ${key}, 1)
    ON CONFLICT (store_id, key) DO UPDATE SET value = store_counters.value + 1
    RETURNING value`;
  return Number(rows[0]!.value);
}

async function nextInvoice(tx: Tx, storeId: string, prefix: string, at: Date): Promise<string> {
  const fy = financialYear(at);
  return formatInvoiceNumber(prefix, fy, await nextCounter(tx, storeId, `invoice:${fy}`));
}
