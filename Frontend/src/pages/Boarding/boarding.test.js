import { describe, expect, it } from 'vitest';
import { nightsBetween } from './boarding';

describe('nightsBetween', () => {
  it('counts nights between drop-off and pick-up', () => {
    expect(nightsBetween('2027-01-01', '2027-01-04')).toBe(3);
    expect(nightsBetween('2027-01-01', '2027-01-01')).toBe(0);
  });

  it('never goes negative or breaks on a missing date', () => {
    expect(nightsBetween('2027-01-04', '2027-01-01')).toBe(0);
    expect(nightsBetween('', '2027-01-01')).toBe(0);
  });
});
