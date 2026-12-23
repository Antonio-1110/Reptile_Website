import { describe, expect, it } from 'vitest';
import i18n from '../i18n';
import { shareImageLines } from './shareImage';

describe('shareImageLines', () => {
  it('puts the title, morph and sex, price and place on the picture, and nothing else', () => {
    const t = i18n.getFixedT('en');
    const lines = shareImageLines(t, {
      title: 'Pied ball python', genes: ['Pied', 'Clown'], sexKey: 'female', priceText: 'NT$8,000', locationText: 'Taipei',
    });
    expect(lines.title).toBe('Pied ball python');
    expect(lines.details).toBe(`Pied / Clown · ${t('createListing.sex.female')}`);
    expect(lines).toMatchObject({ price: 'NT$8,000', place: 'Taipei' });
    expect(Object.keys(lines).sort()).toEqual(['details', 'place', 'price', 'scan', 'title']);
  });

  it('leaves out details the listing has none of', () => {
    const lines = shareImageLines(i18n.getFixedT('zh'), { title: '玉米蛇' });
    expect(lines.details).toBe('');
    expect(lines.scan).not.toBe('shareImage.scan');
  });
});
