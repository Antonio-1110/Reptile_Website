import { beforeEach, describe, expect, it } from 'vitest';
import { clearRecentlyViewed, readRecentlyViewed, rememberViewed } from './recentlyViewed';

describe('recently viewed listings', () => {
  beforeEach(() => localStorage.clear());

  it('keeps the newest first, without repeats, and only a few', () => {
    rememberViewed({ id: 1, title: 'Gecko', price: '500', thumbnail: 't.jpg' });
    rememberViewed({ id: 2, title: 'Lamp', image: 'l.jpg' }, 'equipment');
    rememberViewed({ id: 1, title: 'Gecko' });
    expect(readRecentlyViewed().map((item) => `${item.category}-${item.id}`)).toEqual(['live_animal-1', 'equipment-2']);
    for (let id = 10; id < 30; id += 1) rememberViewed({ id, title: `L${id}` });
    expect(readRecentlyViewed()).toHaveLength(12);
    clearRecentlyViewed();
    expect(readRecentlyViewed()).toEqual([]);
  });

  it('survives broken storage', () => {
    localStorage.setItem('reptilian-recently-viewed', '{not json');
    expect(readRecentlyViewed()).toEqual([]);
  });
});
