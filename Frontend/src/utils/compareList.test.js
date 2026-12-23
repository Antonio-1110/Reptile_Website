import { afterEach, describe, expect, it, vi } from 'vitest';
import { COMPARE_LIMIT, clearCompare, readCompareList, subscribeCompare, toggleCompare } from './compareList';

describe('compare list', () => {
  afterEach(() => localStorage.clear());

  it('adds and removes a listing and tells subscribers', () => {
    const listener = vi.fn();
    const stop = subscribeCompare(listener);
    expect(toggleCompare(5)).toBe(true);
    expect(readCompareList()).toEqual([5]);
    toggleCompare(5);
    expect(readCompareList()).toEqual([]);
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
  });

  it(`refuses a listing past ${COMPARE_LIMIT} and keeps the list unchanged`, () => {
    for (let id = 1; id <= COMPARE_LIMIT; id += 1) toggleCompare(id);
    expect(toggleCompare(99)).toBe(false);
    expect(readCompareList()).toHaveLength(COMPARE_LIMIT);
    clearCompare();
    expect(readCompareList()).toEqual([]);
  });

  it('ignores junk left in storage', () => {
    localStorage.setItem('reptilian-compare', '{"not":"a list"}');
    expect(readCompareList()).toEqual([]);
    localStorage.setItem('reptilian-compare', '[3, "x", -1, 4]');
    expect(readCompareList()).toEqual([3, 4]);
  });
});
