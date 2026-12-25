import { describe, expect, it } from 'vitest';
import { buildMarketplaceUrl, readMarketplaceSearch } from './marketplaceSearch';

describe('marketplace search in the URL', () => {
  it('keeps several species and morph tags through a round trip', () => {
    const tags = [
      { type: 'species', value: 'Ball Pythons' },
      { type: 'species', value: 'Corn Snakes' },
      { type: 'morph', value: 'Pied' },
    ];
    const url = buildMarketplaceUrl('clown', tags);
    expect(readMarketplaceSearch(url.slice(url.indexOf('?')))).toEqual({ term: 'clown', tags });
  });

  it('still opens older links with one species or species_name', () => {
    expect(readMarketplaceSearch('?species=Ball%20Pythons').tags).toEqual([{ type: 'species', value: 'Ball Pythons' }]);
    expect(readMarketplaceSearch('?species_name=Leopard%20Geckos').tags).toEqual([{ type: 'species', value: 'Leopard Geckos' }]);
  });
});
