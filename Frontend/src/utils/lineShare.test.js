import { describe, expect, it } from 'vitest';
import i18n from '../i18n';
import { buildLineShareText, lineShareHref, listingShareUrl } from './lineShare';

const t = i18n.t.bind(i18n);

describe('lineShare', () => {
  it('links to the preview page for each kind of listing', () => {
    expect(listingShareUrl(5, 'live_animal', 'https://www.reptilian.app')).toBe('https://www.reptilian.app/s/posts/5');
    expect(listingShareUrl(9, 'equipment', 'https://www.reptilian.app')).toBe('https://www.reptilian.app/s/equipment/9');
  });

  it('writes a ready post with the title, price, place and link', () => {
    const text = buildLineShareText(t, 'en', { id: 5, category: 'live_animal', title: 'Tremper albino', price: '1800.00', location: 'taipei' }, 'https://x.test');
    expect(text).toBe('Tremper albino\nNT$1,800 · Taipei City\nSee photos and details on Reptilian: https://x.test/s/posts/5');
  });

  it('writes the post in Chinese, and copes with no price', () => {
    const zh = i18n.getFixedT('zh');
    const text = buildLineShareText(zh, 'zh', { id: 2, category: 'equipment', title: '加溫燈', price: null, location: '' }, 'https://x.test');
    expect(text).toBe('加溫燈\n價格私訊 · 台灣\n在 Reptilian 看照片與詳細資料：https://x.test/s/equipment/2');
  });

  it("opens LINE's share page with the post encoded", () => {
    const href = lineShareHref('A & B\nhttps://x.test/s/posts/1');
    expect(href).toBe('https://line.me/R/share?text=A%20%26%20B%0Ahttps%3A%2F%2Fx.test%2Fs%2Fposts%2F1');
    expect(decodeURIComponent(new URL(href).searchParams.get('text'))).toBe('A & B\nhttps://x.test/s/posts/1');
  });
});
