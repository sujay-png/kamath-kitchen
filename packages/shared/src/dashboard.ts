import { z } from 'zod';

export const DASHBOARD_RANGES = ['today', '7d', '30d'] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

export const DashboardQuerySchema = z.object({
  range: z.enum(DASHBOARD_RANGES).default('today'),
});

const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Start of the IST calendar day containing `t`, as a UTC instant. */
export function istMidnight(t: Date): Date {
  const shifted = t.getTime() + IST_OFFSET_MS;
  return new Date(shifted - (shifted % DAY_MS) - IST_OFFSET_MS);
}

export type DashboardWindow = {
  from: Date;
  to: Date;
  prevFrom: Date;
  prevTo: Date;
  unit: 'hour' | 'day';
  /** number of buckets in the series */
  buckets: number;
  compareLabel: string;
};

/**
 * Current window runs from the start of the range up to now; the comparison window is the
 * same stretch one period earlier (today → same weekday last week, so a slow Monday is
 * never judged against a busy Sunday).
 */
export function dashboardWindow(range: DashboardRange, now: Date): DashboardWindow {
  const today = istMidnight(now);
  if (range === 'today') {
    const shift = 7 * DAY_MS;
    const weekday = WEEKDAYS[new Date(today.getTime() + IST_OFFSET_MS).getUTCDay()]!;
    return {
      from: today,
      to: now,
      prevFrom: new Date(today.getTime() - shift),
      prevTo: new Date(now.getTime() - shift),
      unit: 'hour',
      buckets: 24,
      compareLabel: `last ${weekday}`,
    };
  }
  const days = range === '7d' ? 7 : 30;
  const from = new Date(today.getTime() - (days - 1) * DAY_MS);
  const shift = days * DAY_MS;
  return {
    from,
    to: now,
    prevFrom: new Date(from.getTime() - shift),
    prevTo: new Date(now.getTime() - shift),
    unit: 'day',
    buckets: days,
    compareLabel: `previous ${days} days`,
  };
}

/** Percentage change, or null when there is nothing to compare against. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

const money = z.number().int();

export const DashboardSchema = z.object({
  range: z.enum(DASHBOARD_RANGES),
  from: z.string(),
  to: z.string(),
  compareLabel: z.string(),
  kpis: z.object({
    salesPaise: money,
    prevSalesPaise: money,
    orders: z.number().int(),
    prevOrders: z.number().int(),
    cancelled: z.number().int(),
    prevCancelled: z.number().int(),
  }),
  /** Sales (paise) per hour of the day (IST) or per day of the range, oldest first. */
  series: z.object({
    unit: z.enum(['hour', 'day']),
    /** ISO start of each bucket in the current window */
    starts: z.array(z.string()),
    current: z.array(money),
    previous: z.array(money),
  }),
  channels: z.array(z.object({ channel: z.string(), orders: z.number().int(), salesPaise: money })),
  breakdown: z.object({
    itemsPaise: money,
    discountPaise: money,
    deliveryFeePaise: money,
    packagingFeePaise: money,
    roundOffPaise: money,
    totalPaise: money,
    taxPaise: money,
  }),
  topDishes: z.array(z.object({ name: z.string(), quantity: z.number().int(), salesPaise: money })),
  /** Right now, regardless of range. */
  attention: z.object({
    newOrders: z.number().int(),
    readyWaiting: z.number().int(),
    outForDelivery: z.number().int(),
    unpaidOrders: z.number().int(),
    unpaidPaise: money,
    /** cancelled orders with money still to give back */
    refundOrders: z.number().int(),
    refundPaise: money,
    soldOutSizes: z.number().int(),
  }),
  lowStock: z.array(
    z.object({
      variantId: z.string().uuid(),
      productName: z.string(),
      variantName: z.string().nullable(),
      stockQty: z.number().int(),
      threshold: z.number().int(),
    }),
  ),
});
export type Dashboard = z.infer<typeof DashboardSchema>;
