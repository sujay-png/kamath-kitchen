import { describe, expect, it } from 'vitest';
import { formatINR, rupeesToPaise } from './money.js';

describe('money', () => {
  it('converts rupees to integer paise', () => {
    expect(rupeesToPaise(249.5)).toBe(24950);
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
  });
  it('formats INR with Indian grouping', () => {
    expect(formatINR(123456700)).toBe('₹12,34,567');
    expect(formatINR(24950)).toBe('₹249.50');
  });
});
