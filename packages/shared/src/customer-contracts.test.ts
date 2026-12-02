import { describe, expect, it } from 'vitest';
import {
  CustomerListQuerySchema,
  sameAddress,
  UpdateCustomerSchema,
} from './customer-contracts.js';

describe('customer contracts', () => {
  it('matches addresses loosely', () => {
    expect(
      sameAddress(
        { line1: 'Flat 2B, Sai Residency', area: 'Kadri' },
        { line1: 'flat 2b sai residency', area: 'KADRI ' },
      ),
    ).toBe(true);
    expect(
      sameAddress({ line1: 'Flat 2B', area: 'Kadri' }, { line1: 'Flat 2B', area: 'Bejai' }),
    ).toBe(false);
    expect(sameAddress({ line1: 'Flat 2B' }, { line1: 'Flat 2B', area: null })).toBe(true);
  });

  it('parses list query defaults and page numbers from strings', () => {
    expect(CustomerListQuerySchema.parse({})).toEqual({ sort: 'recent', page: 1 });
    expect(CustomerListQuerySchema.parse({ page: '3', sort: 'spent' })).toMatchObject({ page: 3 });
  });

  it('blanks optional fields to null and checks GSTIN', () => {
    expect(UpdateCustomerSchema.parse({ name: ' ', email: '', notes: 'Less spicy' })).toEqual({
      name: null,
      email: null,
      notes: 'Less spicy',
    });
    expect(UpdateCustomerSchema.safeParse({ gstin: 'nope' }).success).toBe(false);
    expect(UpdateCustomerSchema.safeParse({}).success).toBe(false);
  });
});
