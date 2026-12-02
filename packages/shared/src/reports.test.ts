import { describe, expect, it } from 'vitest';
import { istDayBounds, istStamp, reportToCsv, ReportQuerySchema, type Report } from './reports.js';

describe('reports', () => {
  it('turns IST dates into UTC bounds', () => {
    const b = istDayBounds('2026-12-01', '2026-12-02');
    expect(b.start.toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(b.end.toISOString()).toBe('2026-12-02T18:30:00.000Z');
    expect(b.days).toBe(2);
  });

  it('validates the range', () => {
    expect(ReportQuerySchema.safeParse({ from: '2026-12-02', to: '2026-12-01' }).success).toBe(
      false,
    );
    expect(ReportQuerySchema.safeParse({ from: '2025-01-01', to: '2026-12-01' }).success).toBe(
      false,
    );
    expect(ReportQuerySchema.safeParse({ from: '2026-04-01', to: '2027-03-31' }).success).toBe(
      true,
    );
  });

  it('prints IST times', () => {
    expect(istStamp('2026-12-01T18:35:00Z')).toBe('2026-12-02 00:05');
  });

  it('writes Excel-safe CSV with rupees, quoting and a totals line', () => {
    const r: Report = {
      kind: 'orders',
      from: '2026-12-02',
      to: '2026-12-02',
      columns: [
        { key: 'name', label: 'Customer', type: 'text' },
        { key: 'at', label: 'Placed', type: 'datetime' },
        { key: 'qty', label: 'Items', type: 'int' },
        { key: 'total', label: 'Total (₹)', type: 'money' },
      ],
      rows: [
        { name: 'Rao, "Sudhir"', at: '2026-12-02T04:00:00Z', qty: 2, total: 12050 },
        { name: '=HYPERLINK("x")', at: null, qty: 1, total: 500 },
      ],
      totals: { qty: 3, total: 12550 },
      truncated: false,
    };
    expect(reportToCsv(r).split('\r\n')).toEqual([
      'Customer,Placed,Items,Total (₹)',
      '"Rao, ""Sudhir""",2026-12-02 09:30,2,120.50',
      `"'=HYPERLINK(""x"")",,1,5.00`,
      'Total,,3,125.50',
      '',
    ]);
  });
});
