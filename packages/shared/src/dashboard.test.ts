import { describe, expect, it } from 'vitest';
import { dashboardWindow, istMidnight, percentChange } from './dashboard.js';

describe('dashboard windows', () => {
  // 2 Dec 2026, 15:30 IST (a Wednesday) = 10:00 UTC
  const now = new Date('2026-12-02T10:00:00Z');

  it('finds IST midnight, including just after it', () => {
    expect(istMidnight(now).toISOString()).toBe('2026-12-01T18:30:00.000Z');
    // 00:10 IST on 3 Dec is still 2 Dec in UTC
    expect(istMidnight(new Date('2026-12-02T18:40:00Z')).toISOString()).toBe(
      '2026-12-02T18:30:00.000Z',
    );
  });

  it('compares today with the same weekday last week, up to the same time', () => {
    const w = dashboardWindow('today', now);
    expect(w.unit).toBe('hour');
    expect(w.buckets).toBe(24);
    expect(w.compareLabel).toBe('last Wednesday');
    expect(w.prevFrom.toISOString()).toBe('2026-11-24T18:30:00.000Z');
    expect(w.prevTo.toISOString()).toBe('2026-11-25T10:00:00.000Z');
  });

  it('uses whole IST days for 7 and 30 day ranges', () => {
    const w = dashboardWindow('7d', now);
    expect(w.from.toISOString()).toBe('2026-11-25T18:30:00.000Z');
    expect(w.prevFrom.toISOString()).toBe('2026-11-18T18:30:00.000Z');
    expect(w.buckets).toBe(7);
    expect(dashboardWindow('30d', now)).toMatchObject({
      buckets: 30,
      compareLabel: 'previous 30 days',
    });
  });

  it('gives no percentage when there is nothing to compare', () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(50, 100)).toBe(-50);
    expect(percentChange(10, 0)).toBeNull();
  });
});
