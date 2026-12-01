import { describe, expect, it } from 'vitest';
import { istDayStart, normalizePhone } from '../src/orders/orders.service.js';

describe('istDayStart', () => {
  it('returns midnight IST as UTC', () => {
    expect(istDayStart(new Date('2026-12-01T10:00:00Z')).toISOString()).toBe(
      '2026-11-30T18:30:00.000Z',
    );
    // 00:10 IST on 2 Dec is still 1 Dec in UTC
    expect(istDayStart(new Date('2026-12-01T18:40:00Z')).toISOString()).toBe(
      '2026-12-01T18:30:00.000Z',
    );
    expect(istDayStart('2026-12-01').toISOString()).toBe('2026-11-30T18:30:00.000Z');
  });
});

describe('normalizePhone', () => {
  it('normalises Indian numbers to E.164', () => {
    expect(normalizePhone('98450 12345')).toBe('+919845012345');
    expect(normalizePhone('919845012345')).toBe('+919845012345');
    expect(normalizePhone('+91 98450-12345')).toBe('+919845012345');
    expect(normalizePhone('+44 7700 900123')).toBe('+447700900123');
  });
});
