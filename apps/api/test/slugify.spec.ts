import { describe, expect, it } from 'vitest';
import { slugify } from '../src/menu/menu.service.js';

describe('slugify', () => {
  it('makes URL-safe slugs', () => {
    expect(slugify('Cheppi Kheeri (1 kg)')).toBe('cheppi-kheeri-1-kg');
    expect(slugify('  Pickles & Podi  ')).toBe('pickles-podi');
    expect(slugify('Café Dosa')).toBe('cafe-dosa');
    expect(slugify('***')).toBe('item');
  });
});
