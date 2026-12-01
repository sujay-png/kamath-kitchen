import { describe, expect, it } from 'vitest';
import { amountInWords, numberToIndianWords } from './words.js';

describe('numberToIndianWords', () => {
  it('handles small numbers', () => {
    expect(numberToIndianWords(0)).toBe('Zero');
    expect(numberToIndianWords(7)).toBe('Seven');
    expect(numberToIndianWords(15)).toBe('Fifteen');
    expect(numberToIndianWords(40)).toBe('Forty');
    expect(numberToIndianWords(99)).toBe('Ninety Nine');
  });
  it('handles hundreds and thousands', () => {
    expect(numberToIndianWords(100)).toBe('One Hundred');
    expect(numberToIndianWords(360)).toBe('Three Hundred Sixty');
    expect(numberToIndianWords(1005)).toBe('One Thousand Five');
    expect(numberToIndianWords(24_950)).toBe('Twenty Four Thousand Nine Hundred Fifty');
  });
  it('uses lakh and crore', () => {
    expect(numberToIndianWords(1_00_000)).toBe('One Lakh');
    expect(numberToIndianWords(12_34_567)).toBe(
      'Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven',
    );
    expect(numberToIndianWords(3_00_00_001)).toBe('Three Crore One');
    expect(numberToIndianWords(125_00_00_000)).toBe('One Hundred Twenty Five Crore');
  });
  it('rejects bad input', () => {
    expect(() => numberToIndianWords(-1)).toThrow(RangeError);
    expect(() => numberToIndianWords(1.5)).toThrow(RangeError);
  });
});

describe('amountInWords', () => {
  it('formats rupees and paise', () => {
    expect(amountInWords(36_000)).toBe('Rupees Three Hundred Sixty Only');
    expect(amountInWords(24_950)).toBe('Rupees Two Hundred Forty Nine and Fifty Paise Only');
    expect(amountInWords(5)).toBe('Rupees Zero and Five Paise Only');
  });
});
