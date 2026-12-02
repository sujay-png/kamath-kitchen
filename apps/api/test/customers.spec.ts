import { describe, expect, it, vi } from 'vitest';
import { rememberAddress, toSavedAddress } from '../src/customers/customers.service.js';

function fakeTx(existing: { line1: string; line2: string | null }[]) {
  return {
    address: {
      findMany: vi.fn(async () => existing),
      create: vi.fn(async () => ({})),
    },
  };
}

describe('rememberAddress', () => {
  it('saves the first address as default, with area in line2', async () => {
    const tx = fakeTx([]);
    await rememberAddress(tx as never, 'c1', {
      line1: 'Flat 2B, Sai Residency',
      area: 'Kadri',
      city: 'Mangaluru',
    });
    expect(tx.address.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        customerId: 'c1',
        line1: 'Flat 2B, Sai Residency',
        line2: 'Kadri',
        state: 'Karnataka',
        pincode: '',
        isDefault: true,
      }),
    });
  });

  it('skips an address already in the book and adds new ones as non-default', async () => {
    const tx = fakeTx([{ line1: 'Flat 2B, Sai Residency', line2: 'Kadri' }]);
    await rememberAddress(tx as never, 'c1', { line1: 'flat 2b sai residency', area: 'kadri' });
    expect(tx.address.create).not.toHaveBeenCalled();
    await rememberAddress(tx as never, 'c1', { line1: 'Office, 3rd floor', area: 'Bejai' });
    expect(tx.address.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ line2: 'Bejai', isDefault: false }),
    });
  });

  it('maps empty pincode back to null', () => {
    expect(
      toSavedAddress({
        id: 'a',
        label: null,
        line1: 'x',
        line2: null,
        landmark: null,
        city: 'Mangaluru',
        pincode: '',
        isDefault: true,
      }).pincode,
    ).toBeNull();
  });
});
