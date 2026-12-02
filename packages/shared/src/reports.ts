import { z } from 'zod';

export const REPORT_KINDS = ['sales', 'orders', 'items', 'payments', 'gst', 'customers'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

export const REPORT_INFO: Record<
  ReportKind,
  { label: string; description: string; dated: boolean }
> = {
  sales: {
    label: 'Daily sales',
    description: 'One line per day: orders, discounts, fees, GST and net sales',
    dated: true,
  },
  orders: {
    label: 'Orders',
    description: 'Every order with customer, status, payment and amounts',
    dated: true,
  },
  items: {
    label: 'Dishes sold',
    description: 'Quantity and sales for each dish and size',
    dated: true,
  },
  payments: {
    label: 'Payments',
    description: 'Money received, by mode and who took it',
    dated: true,
  },
  gst: {
    label: 'GST summary',
    description: 'Taxable value and CGST/SGST by HSN code and rate (invoiced orders)',
    dated: true,
  },
  customers: {
    label: 'Customers',
    description: 'All customers with lifetime orders and spend',
    dated: false,
  },
};

/** Longest range one report may cover. */
export const REPORT_MAX_DAYS = 366;
/** Rows returned before the report is cut short (with `truncated`). */
export const REPORT_MAX_ROWS = 20_000;

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const ReportQuerySchema = z
  .object({ from: ymd, to: ymd })
  .refine((q) => q.from <= q.to, { message: 'Start date is after the end date', path: ['from'] })
  .refine((q) => istDayBounds(q.from, q.to).days <= REPORT_MAX_DAYS, {
    message: `Pick at most ${REPORT_MAX_DAYS} days`,
    path: ['to'],
  });
export type ReportQuery = z.infer<typeof ReportQuerySchema>;

/** [from 00:00 IST, day after `to` 00:00 IST) as UTC instants. */
export function istDayBounds(from: string, to: string) {
  const start = new Date(`${from}T00:00:00+05:30`);
  const end = new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 86_400_000);
  return { start, end, days: Math.round((end.getTime() - start.getTime()) / 86_400_000) };
}

export const ReportColumnSchema = z.object({
  key: z.string(),
  label: z.string(),
  type: z.enum(['text', 'int', 'money', 'percent', 'date', 'datetime']),
});
export type ReportColumn = z.infer<typeof ReportColumnSchema>;

const cell = z.union([z.string(), z.number(), z.null()]);
export type ReportCell = z.infer<typeof cell>;

export const ReportSchema = z.object({
  kind: z.enum(REPORT_KINDS),
  from: z.string(),
  to: z.string(),
  columns: z.array(ReportColumnSchema),
  rows: z.array(z.record(z.string(), cell)),
  /** Sums of the numeric columns that make sense to add up */
  totals: z.record(z.string(), cell).nullable(),
  truncated: z.boolean(),
});
export type Report = z.infer<typeof ReportSchema>;

const IST_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** ISO instant → "2026-12-02 15:30" in IST (sorts and opens cleanly in Excel). */
export function istStamp(iso: string): string {
  const p = Object.fromEntries(IST_FMT.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p['year']}-${p['month']}-${p['day']} ${p['hour'] === '24' ? '00' : p['hour']}:${p['minute']}`;
}

/** Plain value for a spreadsheet cell: money in rupees with 2 decimals, times in IST. */
export function csvValue(c: ReportColumn, v: ReportCell): string {
  if (v === null || v === undefined) return '';
  if (c.type === 'money' && typeof v === 'number') return (v / 100).toFixed(2);
  if (c.type === 'percent' && typeof v === 'number') return String(v / 100);
  if (c.type === 'datetime' && typeof v === 'string') return istStamp(v);
  return String(v);
}

const quote = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/**
 * CSV for Excel/Sheets. Text that starts with = + - @ is quoted so spreadsheet apps don't
 * treat a customer's name as a formula.
 */
export function reportToCsv(r: Report): string {
  const guard = (c: ReportColumn, s: string) =>
    c.type === 'text' && /^[=+\-@]/.test(s) ? `'${s}` : s;
  const lines = [r.columns.map((c) => quote(c.label)).join(',')];
  for (const row of r.rows)
    lines.push(r.columns.map((c) => quote(guard(c, csvValue(c, row[c.key] ?? null)))).join(','));
  if (r.totals)
    lines.push(
      r.columns
        .map((c, i) => (i === 0 ? 'Total' : quote(csvValue(c, r.totals![c.key] ?? null))))
        .join(','),
    );
  return lines.join('\r\n') + '\r\n';
}
