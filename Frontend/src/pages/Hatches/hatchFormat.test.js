import { describe, expect, it } from 'vitest';
import { formatHatchMonth, priceText } from './hatchFormat';

const t = (key, values) => `${key}:${JSON.stringify(values)}`;

describe('hatch plan formatting', () => {
  it('shows a range, a single price, or nothing', () => {
    expect(priceText(t, { priceFrom: '3000.00', priceTo: '12000.00' }, 'en')).toMatch(/^hatches.priceRange:/);
    expect(priceText(t, { priceFrom: '3000.00', priceTo: null }, 'en')).toMatch(/^hatches.price:/);
    expect(priceText(t, { priceFrom: '3000.00', priceTo: '3000.00' }, 'en')).toMatch(/^hatches.price:/);
    expect(priceText(t, { priceFrom: null, priceTo: null }, 'en')).toBe('');
  });

  it('names the hatch month in the reader language', () => {
    expect(formatHatchMonth('2027-05-01', 'en')).toBe('May 2027');
    expect(formatHatchMonth('2027-05-01', 'zh')).toBe('2027年5月');
    expect(formatHatchMonth(null, 'en')).toBe('');
  });
});
