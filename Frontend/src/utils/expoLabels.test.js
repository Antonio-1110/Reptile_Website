import { describe, expect, it } from 'vitest';
import { LABELS_PER_SHEET, layoutSheets, qrCodePath, sexNotation, sexWordKey } from './expoLabels';

describe('expo label helpers', () => {
  it('writes sex in keeper notation, with unsexed animals as 0.0.1', () => {
    expect(sexNotation('1.0')).toBe('1.0');
    expect(sexNotation('0.1')).toBe('0.1');
    expect(sexNotation('unsexed')).toBe('0.0.1');
    expect(sexNotation(undefined)).toBe('0.0.1');
    expect(['1.0', '0.1', 'unsexed'].map(sexWordKey)).toEqual(['male', 'female', 'unsexed']);
  });

  it('draws a square QR code with a white border around the dark modules', () => {
    const { size, d } = qrCodePath('https://www.reptilian.app/posts/40');
    // A URL this long needs at least a version 2 code (25 modules), plus 2 modules of border each side.
    expect(size).toBeGreaterThanOrEqual(29);
    expect(d.startsWith('M2 2')).toBe(true); // the finder pattern's corner, just inside the border
    expect(d).not.toMatch(/M[01] /);
  });

  it('fills sheets of 21 and starts a new sheet for the rest', () => {
    const items = Array.from({ length: 23 }, (_, index) => index);
    const sheets = layoutSheets(items);
    expect(sheets.map((sheet) => sheet.length)).toEqual([LABELS_PER_SHEET, 2]);
  });

  it('leaves used stickers blank at the start of the first sheet', () => {
    const sheets = layoutSheets(['a', 'b'], 3);
    expect(sheets).toEqual([[null, null, null, 'a', 'b']]);
  });

  it('ignores a skip that is negative, not a number or a whole sheet or more', () => {
    expect(layoutSheets(['a'], -4)).toEqual([['a']]);
    expect(layoutSheets(['a'], 'x')).toEqual([['a']]);
    expect(layoutSheets(['a'], 99)[0].filter((slot) => slot === null)).toHaveLength(LABELS_PER_SHEET - 1);
  });
});
