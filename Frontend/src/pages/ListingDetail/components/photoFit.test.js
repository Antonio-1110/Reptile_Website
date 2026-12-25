import { describe, expect, it } from 'vitest';
import { MAX_CROP, cropToFill } from './photoFit';

describe('cropToFill', () => {
  it('is nothing when the shapes match', () => {
    expect(cropToFill(1.5, 1.5)).toBe(0);
  });

  it('measures the hidden share whichever side is cut', () => {
    expect(cropToFill(1, 2)).toBeCloseTo(0.5);
    expect(cropToFill(2, 1)).toBeCloseTo(0.5);
  });

  it('fills a wide screen with an ordinary photo, but not with a tall one', () => {
    const frame = 1350 / 770;
    expect(cropToFill(4 / 3, frame)).toBeLessThanOrEqual(MAX_CROP);
    expect(cropToFill(3 / 4, frame)).toBeGreaterThan(MAX_CROP);
  });
});
