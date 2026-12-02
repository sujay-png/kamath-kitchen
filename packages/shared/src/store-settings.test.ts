import { describe, expect, it } from 'vitest';
import { UpdateStoreSchema } from './contracts.js';
import {
  deliveryFeeFor,
  formatHHMM,
  openNow,
  readSettings,
  StoreSettingsSchema,
} from './store-settings.js';

describe('store settings', () => {
  it('fills every default from empty or partial JSON', () => {
    const s = readSettings({ delivery: { feePaise: 4000 } });
    expect(s.delivery).toMatchObject({ enabled: true, feePaise: 4000, freeAbovePaise: 49_900 });
    expect(s.hours.mon).toEqual({ closed: false, open: '07:00', close: '21:30' });
    expect(readSettings(null).billing.roundToRupee).toBe(false);
  });

  it('falls back to defaults when stored JSON is invalid', () => {
    expect(readSettings({ delivery: { feePaise: -5 } }).delivery.feePaise).toBe(3000);
  });

  it('rejects closing before opening', () => {
    const r = StoreSettingsSchema.safeParse({ hours: { mon: { open: '22:00', close: '07:00' } } });
    expect(r.success).toBe(false);
    expect(
      StoreSettingsSchema.safeParse({
        hours: { mon: { closed: true, open: '22:00', close: '07:00' } },
      }).success,
    ).toBe(true);
  });

  it('computes the delivery fee', () => {
    const s = readSettings({});
    expect(deliveryFeeFor(s, 33_000)).toBe(3000);
    expect(deliveryFeeFor(s, 49_900)).toBe(0);
    expect(deliveryFeeFor(readSettings({ delivery: { freeAbovePaise: 0 } }), 900_000)).toBe(3000);
  });

  it('knows whether the store is open now (IST)', () => {
    const s = readSettings({
      hours: { tue: { open: '07:00', close: '21:30' }, wed: { closed: true } },
    });
    // Tue 1 Dec 2026, 12:00 IST = 06:30 UTC
    expect(openNow(s, new Date('2026-12-01T06:30:00Z'))).toMatchObject({
      open: true,
      closesAt: '21:30',
    });
    // Tue 22:00 IST
    expect(openNow(s, new Date('2026-12-01T16:30:00Z')).open).toBe(false);
    // Wed closed
    expect(openNow(s, new Date('2026-12-02T06:30:00Z'))).toMatchObject({
      open: false,
      closesAt: null,
    });
  });

  it('formats times', () => {
    expect(formatHHMM('21:30')).toBe('9:30 PM');
    expect(formatHHMM('00:05')).toBe('12:05 AM');
    expect(formatHHMM('12:00')).toBe('12:00 PM');
  });
});

describe('UpdateStoreSchema', () => {
  it('accepts real GSTIN, FSSAI and pincode values and blanks them to null', () => {
    const ok = UpdateStoreSchema.parse({
      gstin: ' 29abcde1234f1z5 ',
      fssaiNo: '11223344556677',
      pincode: '575003',
      email: '',
    });
    expect(ok).toMatchObject({
      gstin: '29ABCDE1234F1Z5',
      fssaiNo: '11223344556677',
      pincode: '575003',
      email: null,
    });
    expect(UpdateStoreSchema.parse({ gstin: '', pincode: '' })).toMatchObject({
      gstin: null,
      pincode: null,
    });
  });

  it('rejects malformed values with a field message', () => {
    const r = UpdateStoreSchema.safeParse({
      gstin: 'BADGSTIN',
      fssaiNo: '123',
      pincode: '57500',
      invoicePrefix: 'k',
    });
    expect(r.success).toBe(false);
    const paths = r.error?.issues.map((i) => i.path.join('.'));
    expect(paths).toEqual(expect.arrayContaining(['gstin', 'fssaiNo', 'pincode', 'invoicePrefix']));
  });
});
