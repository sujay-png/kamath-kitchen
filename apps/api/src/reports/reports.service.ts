import { Injectable } from '@nestjs/common';
import {
  REPORT_MAX_ROWS,
  istDayBounds,
  taxFromInclusive,
  type Report,
  type ReportCell,
  type ReportColumn,
  type ReportKind,
  type ReportQuery,
} from '@kfe/shared';
import { PrismaService } from '../prisma/prisma.service.js';

type Num = bigint | number | null;
const n = (v: Num | undefined) => Number(v ?? 0);
const iso = (d: Date | null) => d?.toISOString() ?? null;
type Row = Record<string, ReportCell>;

const col = (key: string, label: string, type: ReportColumn['type'] = 'text'): ReportColumn => ({
  key,
  label,
  type,
});

const CHANNEL: Record<string, string> = { counter: 'Counter', phone: 'Phone', online: 'Website' };
const FULFILMENT: Record<string, string> = {
  delivery: 'Delivery',
  pickup: 'Pickup',
  dine_in: 'Dine-in',
};
const STATUS: Record<string, string> = {
  new: 'New',
  preparing: 'Preparing',
  ready: 'Ready',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  picked_up: 'Picked up',
  cancelled: 'Cancelled',
};
const PAY_STATUS: Record<string, string> = {
  unpaid: 'Unpaid',
  partially_paid: 'Part paid',
  paid: 'Paid',
  refunded: 'Refunded',
  partially_refunded: 'Part refunded',
};
const MODE: Record<string, string> = {
  cod: 'Cash on delivery',
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  netbanking: 'Net banking',
  wallet: 'Wallet',
  online: 'Online',
};
const label = (map: Record<string, string>, v: string | null) => (v ? (map[v] ?? v) : null);

/** Sum the given numeric columns. */
function sumRows(rows: Row[], keys: string[]): Row {
  return Object.fromEntries(keys.map((k) => [k, rows.reduce((s, r) => s + Number(r[k] ?? 0), 0)]));
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async build(storeId: string, kind: ReportKind, q: ReportQuery): Promise<Report> {
    const { start, end } = istDayBounds(q.from, q.to);
    const built = await this[kind](storeId, start, end);
    return {
      kind,
      from: q.from,
      to: q.to,
      ...built,
      truncated: built.rows.length >= REPORT_MAX_ROWS,
    };
  }

  private async sales(storeId: string, start: Date, end: Date) {
    const rows = await this.prisma.db.$queryRaw<
      {
        day: string;
        orders: Num;
        cancelled: Num;
        items: Num;
        discount: Num;
        delivery: Num;
        packaging: Num;
        round_off: Num;
        tax: Num;
        total: Num;
        paid: Num;
        refunded: Num;
      }[]
    >`
      SELECT to_char(placed_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
             count(*) FILTER (WHERE status <> 'cancelled') AS orders,
             count(*) FILTER (WHERE status = 'cancelled') AS cancelled,
             sum(subtotal_paise) FILTER (WHERE status <> 'cancelled') AS items,
             sum(discount_paise) FILTER (WHERE status <> 'cancelled') AS discount,
             sum(delivery_fee_paise) FILTER (WHERE status <> 'cancelled') AS delivery,
             sum(packaging_fee_paise) FILTER (WHERE status <> 'cancelled') AS packaging,
             sum(round_off_paise) FILTER (WHERE status <> 'cancelled') AS round_off,
             sum(tax_paise) FILTER (WHERE status <> 'cancelled') AS tax,
             sum(total_paise) FILTER (WHERE status <> 'cancelled') AS total,
             sum(amount_paid_paise) FILTER (WHERE status <> 'cancelled') AS paid,
             sum(refunded_paise) AS refunded
      FROM orders
      WHERE store_id = ${storeId}::uuid AND placed_at >= ${start} AND placed_at < ${end}
      GROUP BY 1 ORDER BY 1`;
    const out: Row[] = rows.map((r) => ({
      day: r.day,
      orders: n(r.orders),
      cancelled: n(r.cancelled),
      items: n(r.items),
      discount: n(r.discount),
      delivery: n(r.delivery),
      packaging: n(r.packaging),
      roundOff: n(r.round_off),
      net: n(r.total),
      tax: n(r.tax),
      due: n(r.total) - n(r.paid),
      refunded: n(r.refunded),
    }));
    const numeric = [
      'orders',
      'cancelled',
      'items',
      'discount',
      'delivery',
      'packaging',
      'roundOff',
      'net',
      'tax',
      'due',
      'refunded',
    ];
    return {
      columns: [
        col('day', 'Date', 'date'),
        col('orders', 'Orders', 'int'),
        col('cancelled', 'Cancelled', 'int'),
        col('items', 'Item sales', 'money'),
        col('discount', 'Discounts', 'money'),
        col('delivery', 'Delivery fees', 'money'),
        col('packaging', 'Packaging', 'money'),
        col('roundOff', 'Round off', 'money'),
        col('net', 'Net sales', 'money'),
        col('tax', 'GST included', 'money'),
        col('due', 'Still to collect', 'money'),
        col('refunded', 'Refunded', 'money'),
      ],
      rows: out,
      totals: out.length ? sumRows(out, numeric) : null,
    };
  }

  private async orders(storeId: string, start: Date, end: Date) {
    const rows = await this.prisma.db.order.findMany({
      where: { storeId, placedAt: { gte: start, lt: end } },
      orderBy: { placedAt: 'asc' },
      take: REPORT_MAX_ROWS,
      select: {
        number: true,
        invoiceNumber: true,
        placedAt: true,
        channel: true,
        fulfilment: true,
        status: true,
        paymentStatus: true,
        paymentMode: true,
        guestName: true,
        guestPhone: true,
        customer: { select: { name: true, phone: true } },
        subtotalPaise: true,
        discountPaise: true,
        deliveryFeePaise: true,
        packagingFeePaise: true,
        roundOffPaise: true,
        taxPaise: true,
        totalPaise: true,
        amountPaidPaise: true,
        refundedPaise: true,
        couponCode: true,
        cancelReason: true,
        _count: { select: { items: true } },
      },
    });
    const out: Row[] = rows.map((o) => {
      const live = o.status !== 'cancelled';
      return {
        number: o.number,
        invoice: o.invoiceNumber,
        placedAt: iso(o.placedAt),
        channel: label(CHANNEL, o.channel),
        type: label(FULFILMENT, o.fulfilment),
        customer: o.customer?.name ?? o.guestName,
        phone: o.customer?.phone ?? o.guestPhone,
        status: label(STATUS, o.status),
        payment: label(PAY_STATUS, o.paymentStatus),
        mode: label(MODE, o.paymentMode),
        lines: o._count.items,
        items: o.subtotalPaise,
        discount: o.discountPaise,
        coupon: o.couponCode,
        fees: o.deliveryFeePaise + o.packagingFeePaise,
        roundOff: o.roundOffPaise,
        tax: o.taxPaise,
        total: o.totalPaise,
        paid: o.amountPaidPaise,
        due: live ? Math.max(0, o.totalPaise - o.amountPaidPaise) : 0,
        refunded: o.refundedPaise,
        note: o.cancelReason,
      };
    });
    const live = out.filter((r) => r['status'] !== STATUS['cancelled']);
    return {
      columns: [
        col('number', 'Order no.', 'int'),
        col('invoice', 'Invoice no.'),
        col('placedAt', 'Placed', 'datetime'),
        col('channel', 'Channel'),
        col('type', 'Type'),
        col('customer', 'Customer'),
        col('phone', 'Phone'),
        col('status', 'Status'),
        col('payment', 'Payment'),
        col('mode', 'Mode'),
        col('lines', 'Lines', 'int'),
        col('items', 'Item sales', 'money'),
        col('discount', 'Discount', 'money'),
        col('coupon', 'Coupon'),
        col('fees', 'Fees', 'money'),
        col('roundOff', 'Round off', 'money'),
        col('tax', 'GST included', 'money'),
        col('total', 'Total', 'money'),
        col('paid', 'Paid', 'money'),
        col('due', 'Due', 'money'),
        col('refunded', 'Refunded', 'money'),
        col('note', 'Cancel reason'),
      ],
      rows: out,
      // Sales totals leave cancelled orders out; refunds count on every order.
      totals: out.length
        ? {
            ...sumRows(live, [
              'items',
              'discount',
              'fees',
              'roundOff',
              'tax',
              'total',
              'paid',
              'due',
            ]),
            ...sumRows(out, ['refunded']),
          }
        : null,
    };
  }

  private async items(storeId: string, start: Date, end: Date) {
    const rows = await this.prisma.db.$queryRaw<
      { name: string; size: string | null; qty: Num; orders: Num; sales: Num; discount: Num }[]
    >`
      SELECT i.product_name AS name, i.variant_name AS size, sum(i.quantity) AS qty,
             count(DISTINCT i.order_id) AS orders, sum(i.line_total_paise) AS sales,
             sum(i.discount_paise) AS discount
      FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE o.store_id = ${storeId}::uuid AND o.status <> 'cancelled'
        AND o.placed_at >= ${start} AND o.placed_at < ${end}
      GROUP BY 1, 2
      ORDER BY qty DESC, sales DESC
      LIMIT ${REPORT_MAX_ROWS}`;
    const out: Row[] = rows.map((r) => ({
      name: r.name,
      size: r.size,
      qty: n(r.qty),
      orders: n(r.orders),
      discount: n(r.discount),
      sales: n(r.sales),
    }));
    return {
      columns: [
        col('name', 'Dish'),
        col('size', 'Size'),
        col('qty', 'Quantity', 'int'),
        col('orders', 'Orders', 'int'),
        col('discount', 'Discount given', 'money'),
        col('sales', 'Sales (incl. GST)', 'money'),
      ],
      rows: out,
      totals: out.length ? sumRows(out, ['qty', 'discount', 'sales']) : null,
    };
  }

  private async payments(storeId: string, start: Date, end: Date) {
    const rows = await this.prisma.db.payment.findMany({
      where: { order: { storeId }, status: 'captured', createdAt: { gte: start, lt: end } },
      orderBy: { createdAt: 'asc' },
      take: REPORT_MAX_ROWS,
      select: {
        createdAt: true,
        mode: true,
        amountPaise: true,
        status: true,
        providerRef: true,
        note: true,
        receivedBy: { select: { name: true } },
        order: { select: { number: true, invoiceNumber: true } },
      },
    });
    const out: Row[] = rows.map((p) => ({
      at: iso(p.createdAt),
      order: p.order.number,
      invoice: p.order.invoiceNumber,
      mode: label(MODE, p.mode),
      amount: p.amountPaise,
      status: p.amountPaise < 0 ? 'Refund' : 'Received',
      note: p.note,
      by: p.receivedBy?.name ?? null,
      ref: p.providerRef,
    }));
    return {
      columns: [
        col('at', 'Received', 'datetime'),
        col('order', 'Order no.', 'int'),
        col('invoice', 'Invoice no.'),
        col('mode', 'Mode'),
        col('amount', 'Amount', 'money'),
        col('status', 'Status'),
        col('by', 'By'),
        col('note', 'Note'),
        col('ref', 'Reference'),
      ],
      rows: out,
      totals: out.length ? sumRows(out, ['amount']) : null,
    };
  }

  /**
   * HSN-wise summary of invoiced (non-cancelled) orders — the basis of GSTR-1 table 12.
   * Item tax is worked out per line exactly as billing does; whatever GST is left on the
   * order (fees) is shown as its own line so the totals match the bills.
   */
  private async gst(storeId: string, start: Date, end: Date) {
    const lines = await this.prisma.db.$queryRaw<
      { order_id: string; hsn: string | null; rate: number; qty: number; total: number }[]
    >`
      SELECT i.order_id, i.hsn_code AS hsn, i.tax_rate_bps AS rate, i.quantity AS qty,
             i.line_total_paise AS total
      FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE o.store_id = ${storeId}::uuid AND o.status <> 'cancelled'
        AND o.invoice_number IS NOT NULL
        AND o.placed_at >= ${start} AND o.placed_at < ${end}`;
    const orders = await this.prisma.db.order.findMany({
      where: {
        storeId,
        status: { not: 'cancelled' },
        invoiceNumber: { not: null },
        placedAt: { gte: start, lt: end },
      },
      select: {
        id: true,
        taxPaise: true,
        deliveryFeePaise: true,
        packagingFeePaise: true,
      },
    });

    const groups = new Map<
      string,
      { hsn: string; rate: number; qty: number; value: number; tax: number }
    >();
    const add = (hsn: string, rate: number, qty: number, value: number, tax: number) => {
      const key = `${hsn}|${rate}`;
      const g = groups.get(key) ?? { hsn, rate, qty: 0, value: 0, tax: 0 };
      g.qty += qty;
      g.value += value;
      g.tax += tax;
      groups.set(key, g);
    };
    const itemTax = new Map<string, number>();
    for (const l of lines) {
      const tax = taxFromInclusive(Number(l.total), l.rate);
      itemTax.set(l.order_id, (itemTax.get(l.order_id) ?? 0) + tax);
      add(l.hsn ?? '996331', l.rate, Number(l.qty), Number(l.total), tax);
    }
    let feeValue = 0;
    let feeTax = 0;
    for (const o of orders) {
      feeValue += o.deliveryFeePaise + o.packagingFeePaise;
      feeTax += o.taxPaise - (itemTax.get(o.id) ?? 0);
    }

    const out: Row[] = [...groups.values()]
      .sort((a, b) => a.hsn.localeCompare(b.hsn) || a.rate - b.rate)
      .map((g) => this.gstRow(g.hsn, 'Food & beverages', g.rate, g.qty, g.value, g.tax));
    if (feeValue || feeTax) {
      const rate =
        feeTax && feeValue - feeTax ? Math.round((feeTax / (feeValue - feeTax)) * 10_000) : 0;
      out.push(this.gstRow('—', 'Delivery & packaging charges', rate, null, feeValue, feeTax));
    }
    return {
      columns: [
        col('hsn', 'HSN / SAC'),
        col('description', 'Description'),
        col('rate', 'GST rate', 'percent'),
        col('qty', 'Quantity', 'int'),
        col('taxable', 'Taxable value', 'money'),
        col('cgst', 'CGST', 'money'),
        col('sgst', 'SGST', 'money'),
        col('tax', 'Total GST', 'money'),
        col('value', 'Invoice value', 'money'),
      ],
      rows: out,
      totals: out.length ? sumRows(out, ['qty', 'taxable', 'cgst', 'sgst', 'tax', 'value']) : null,
    };
  }

  private gstRow(
    hsn: string,
    description: string,
    rate: number,
    qty: number | null,
    value: number,
    tax: number,
  ): Row {
    // Same split as the printed bills: CGST rounds down, SGST takes the odd paisa.
    const cgst = Math.floor(tax / 2);
    return {
      hsn,
      description,
      rate,
      qty,
      taxable: value - tax,
      cgst,
      sgst: tax - cgst,
      tax,
      value,
    };
  }

  private async customers(storeId: string) {
    const rows = await this.prisma.db.$queryRaw<
      {
        name: string | null;
        phone: string;
        email: string | null;
        gstin: string | null;
        source: string;
        created_at: Date;
        orders: Num;
        spent: Num;
        first_at: Date | null;
        last_at: Date | null;
        addresses: Num;
      }[]
    >`
      SELECT c.name, c.phone, c.email, c.gstin, c.source::text AS source, c.created_at,
             count(o.id) FILTER (WHERE o.status <> 'cancelled') AS orders,
             sum(o.total_paise) FILTER (WHERE o.status <> 'cancelled') AS spent,
             min(o.placed_at) FILTER (WHERE o.status <> 'cancelled') AS first_at,
             max(o.placed_at) FILTER (WHERE o.status <> 'cancelled') AS last_at,
             (SELECT count(*) FROM addresses a WHERE a.customer_id = c.id) AS addresses
      FROM customers c LEFT JOIN orders o ON o.customer_id = c.id
      WHERE c.store_id = ${storeId}::uuid
      GROUP BY c.id
      ORDER BY spent DESC NULLS LAST, c.created_at
      LIMIT ${REPORT_MAX_ROWS}`;
    const SOURCE: Record<string, string> = {
      counter: 'Counter',
      manual: 'Phone',
      online: 'Website',
      imported: 'Imported',
    };
    const out: Row[] = rows.map((r) => ({
      name: r.name,
      phone: r.phone,
      email: r.email,
      gstin: r.gstin,
      orders: n(r.orders),
      spent: n(r.spent),
      first: iso(r.first_at),
      last: iso(r.last_at),
      addresses: n(r.addresses),
      source: label(SOURCE, r.source),
      added: iso(r.created_at),
    }));
    return {
      columns: [
        col('name', 'Name'),
        col('phone', 'Phone'),
        col('email', 'Email'),
        col('gstin', 'GSTIN'),
        col('orders', 'Orders', 'int'),
        col('spent', 'Spent', 'money'),
        col('first', 'First order', 'datetime'),
        col('last', 'Last order', 'datetime'),
        col('addresses', 'Saved addresses', 'int'),
        col('source', 'Came from'),
        col('added', 'Added', 'datetime'),
      ],
      rows: out,
      totals: out.length ? sumRows(out, ['orders', 'spent']) : null,
    };
  }
}
