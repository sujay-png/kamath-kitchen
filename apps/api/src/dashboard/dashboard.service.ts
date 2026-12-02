import { Injectable } from '@nestjs/common';
import { dashboardWindow, type Dashboard, type DashboardRange } from '@kfe/shared';
import { PrismaService } from '../prisma/prisma.service.js';

type Num = bigint | number | null;
const n = (v: Num) => Number(v ?? 0);

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async get(storeId: string, range: DashboardRange, now = new Date()): Promise<Dashboard> {
    const w = dashboardWindow(range, now);
    const size = w.unit === 'hour' ? 3600 : 86400;
    const db = this.prisma.db;

    const [buckets, channels, top, attention, unpaid, soldOut, low] = await Promise.all([
      // Sales per bucket for both windows. Bucket = whole hours/days since the window start.
      db.$queryRaw<{ cur: boolean; bucket: number; orders: Num; sales: Num; cancelled: Num }[]>`
        SELECT cur, bucket,
               count(*) FILTER (WHERE status <> 'cancelled') AS orders,
               sum(total_paise) FILTER (WHERE status <> 'cancelled') AS sales,
               count(*) FILTER (WHERE status = 'cancelled') AS cancelled
        FROM (
          SELECT o.status, o.total_paise, o.placed_at >= ${w.from} AS cur,
                 floor(extract(epoch FROM o.placed_at - CASE WHEN o.placed_at >= ${w.from}
                   THEN ${w.from}::timestamptz ELSE ${w.prevFrom}::timestamptz END) / ${size})::int AS bucket
          FROM orders o
          WHERE o.store_id = ${storeId}::uuid
            AND ((o.placed_at >= ${w.from} AND o.placed_at < ${w.to})
              OR (o.placed_at >= ${w.prevFrom} AND o.placed_at < ${w.prevTo}))
        ) t
        GROUP BY cur, bucket`,
      db.$queryRaw<
        {
          channel: string;
          orders: Num;
          sales: Num;
          items: Num;
          discount: Num;
          delivery: Num;
          packaging: Num;
          round_off: Num;
          tax: Num;
        }[]
      >`
        SELECT channel::text AS channel, count(*) AS orders, sum(total_paise) AS sales,
               sum(subtotal_paise) AS items, sum(discount_paise) AS discount,
               sum(delivery_fee_paise) AS delivery, sum(packaging_fee_paise) AS packaging,
               sum(round_off_paise) AS round_off, sum(tax_paise) AS tax
        FROM orders
        WHERE store_id = ${storeId}::uuid AND status <> 'cancelled'
          AND placed_at >= ${w.from} AND placed_at < ${w.to}
        GROUP BY channel
        ORDER BY sales DESC`,
      db.$queryRaw<{ name: string; quantity: Num; sales: Num }[]>`
        SELECT i.product_name AS name, sum(i.quantity) AS quantity, sum(i.line_total_paise) AS sales
        FROM order_items i JOIN orders o ON o.id = i.order_id
        WHERE o.store_id = ${storeId}::uuid AND o.status <> 'cancelled'
          AND o.placed_at >= ${w.from} AND o.placed_at < ${w.to}
        GROUP BY i.product_name
        ORDER BY quantity DESC, sales DESC
        LIMIT 5`,
      db.order.groupBy({
        by: ['status'],
        where: { storeId, status: { in: ['new', 'ready', 'out_for_delivery'] } },
        _count: { _all: true },
      }),
      db.$queryRaw<{ orders: Num; due: Num; refunds: Num; refund_due: Num }[]>`
        SELECT count(*) FILTER (WHERE status IN ('delivered', 'picked_up')
                 AND total_paise > amount_paid_paise) AS orders,
               sum(total_paise - amount_paid_paise) FILTER (WHERE status IN ('delivered', 'picked_up')
                 AND total_paise > amount_paid_paise) AS due,
               count(*) FILTER (WHERE status = 'cancelled' AND amount_paid_paise > refunded_paise) AS refunds,
               sum(amount_paid_paise - refunded_paise)
                 FILTER (WHERE status = 'cancelled' AND amount_paid_paise > refunded_paise) AS refund_due
        FROM orders
        WHERE store_id = ${storeId}::uuid`,
      db.variant.count({
        where: {
          product: { storeId, status: 'active' },
          OR: [{ isAvailable: false }, { stockQty: 0 }],
        },
      }),
      db.$queryRaw<
        {
          id: string;
          product_name: string;
          variant_name: string;
          stock_qty: number;
          threshold: number;
          variants: Num;
        }[]
      >`
        SELECT v.id, p.name AS product_name, v.name AS variant_name, v.stock_qty,
               v.low_stock_threshold AS threshold,
               (SELECT count(*) FROM variants x WHERE x.product_id = p.id) AS variants
        FROM variants v JOIN products p ON p.id = v.product_id
        WHERE p.store_id = ${storeId}::uuid AND p.status = 'active' AND v.is_available
          AND v.stock_qty IS NOT NULL AND v.stock_qty <= v.low_stock_threshold
        ORDER BY v.stock_qty, p.name
        LIMIT 8`,
    ]);

    const current = Array<number>(w.buckets).fill(0);
    const previous = Array<number>(w.buckets).fill(0);
    const k = { orders: 0, prevOrders: 0, cancelled: 0, prevCancelled: 0, sales: 0, prevSales: 0 };
    for (const b of buckets) {
      if (b.bucket < 0 || b.bucket >= w.buckets) continue;
      (b.cur ? current : previous)[b.bucket] = n(b.sales);
      if (b.cur) {
        k.orders += n(b.orders);
        k.cancelled += n(b.cancelled);
        k.sales += n(b.sales);
      } else {
        k.prevOrders += n(b.orders);
        k.prevCancelled += n(b.cancelled);
        k.prevSales += n(b.sales);
      }
    }
    const sum = (key: 'items' | 'discount' | 'delivery' | 'packaging' | 'round_off' | 'tax') =>
      channels.reduce((s, c) => s + n(c[key]), 0);
    const count = (s: string) => attention.find((a) => a.status === s)?._count._all ?? 0;

    return {
      range,
      from: w.from.toISOString(),
      to: w.to.toISOString(),
      compareLabel: w.compareLabel,
      kpis: {
        salesPaise: k.sales,
        prevSalesPaise: k.prevSales,
        orders: k.orders,
        prevOrders: k.prevOrders,
        cancelled: k.cancelled,
        prevCancelled: k.prevCancelled,
      },
      series: {
        unit: w.unit,
        starts: current.map((_, i) => new Date(w.from.getTime() + i * size * 1000).toISOString()),
        current,
        previous,
      },
      channels: channels.map((c) => ({
        channel: c.channel,
        orders: n(c.orders),
        salesPaise: n(c.sales),
      })),
      breakdown: {
        itemsPaise: sum('items'),
        discountPaise: sum('discount'),
        deliveryFeePaise: sum('delivery'),
        packagingFeePaise: sum('packaging'),
        roundOffPaise: sum('round_off'),
        totalPaise: k.sales,
        taxPaise: sum('tax'),
      },
      topDishes: top.map((t) => ({
        name: t.name,
        quantity: n(t.quantity),
        salesPaise: n(t.sales),
      })),
      attention: {
        newOrders: count('new'),
        readyWaiting: count('ready'),
        outForDelivery: count('out_for_delivery'),
        unpaidOrders: n(unpaid[0]?.orders ?? 0),
        unpaidPaise: n(unpaid[0]?.due ?? 0),
        refundOrders: n(unpaid[0]?.refunds ?? 0),
        refundPaise: n(unpaid[0]?.refund_due ?? 0),
        soldOutSizes: soldOut,
      },
      lowStock: low.map((l) => ({
        variantId: l.id,
        productName: l.product_name,
        variantName: n(l.variants) > 1 || l.variant_name !== 'Regular' ? l.variant_name : null,
        stockQty: l.stock_qty,
        threshold: l.threshold,
      })),
    };
  }
}
