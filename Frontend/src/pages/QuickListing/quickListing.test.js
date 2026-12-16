import { describe, expect, it } from 'vitest';
import i18n from '../../i18n';
import { buildQuickTitle, loadQuickDefaults, saveQuickDefaults, toListingForm } from './quickListing';

const t = i18n.t.bind(i18n);
const SPECIES = [{ id: 7, name: 'Leopard Geckos', aliases: ['豹紋守宮'] }];

describe('quickListing helpers', () => {
  it('makes a title from the species, genes and sex', () => {
    expect(buildQuickTitle(t, { speciesName: 'Leopard Geckos', sex: 'male', genetics: ' Tremper ' })).toBe('Leopard Geckos · Tremper · Male');
    expect(buildQuickTitle(t, { speciesName: 'Leopard Geckos', sex: 'unsexed', genetics: '' })).toBe('Leopard Geckos');
  });

  it('resolves a typed alias to the catalog species', () => {
    const form = toListingForm(t, {
      species: '豹紋守宮', sex: 'female', lifeStage: 'juvenile', genetics: '', price: '1200', title: '', notes: '', location: 'taipei', shippingMethods: [],
    }, SPECIES);
    expect(form).toMatchObject({ speciesId: 7, species: 'Leopard Geckos', title: 'Leopard Geckos · Female' });
  });

  it('sends an unknown species as typed, for review', () => {
    const form = toListingForm(t, {
      species: 'Mystery Gecko', sex: 'unsexed', lifeStage: 'adult', genetics: '', price: '1', title: 'Mine', notes: ' hi ', location: 'taipei', shippingMethods: [],
    }, SPECIES);
    expect(form).toMatchObject({ speciesId: null, species: 'Mystery Gecko', title: 'Mine', description: 'hi' });
  });

  it('remembers place and delivery, with safe defaults', () => {
    expect(loadQuickDefaults()).toEqual({ location: '', shippingMethods: ['localPickup'] });
    saveQuickDefaults({ location: 'kaohsiung', shippingMethods: ['shipping'] });
    expect(loadQuickDefaults()).toEqual({ location: 'kaohsiung', shippingMethods: ['shipping'] });
    localStorage.setItem('quickListingDefaults', '{not json');
    expect(loadQuickDefaults().location).toBe('');
  });
});
