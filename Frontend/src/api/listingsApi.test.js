import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createListing, getListingsPage, saveListingPhotos, updateListing, getSexKey, listingQueryString, parseListingQuery } from './listingsApi';

// A fetch stand-in that records the URL and answers with one page of API results.
function mockFetch(results = [], { next = null, count = results.length } = {}) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ results, count, next }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const requestedParams = (fetchMock) => new URL(fetchMock.mock.calls[0][0]).searchParams;

describe('getListingsPage: marketplace filters → API query', () => {
  beforeEach(() => mockFetch());
  afterEach(() => vi.unstubAllGlobals());

  it('sends every species tag (listings of any of them)', async () => {
    const fetchMock = mockFetch();
    await getListingsPage({
      tags: [{ type: 'species', value: 'Ball Pythons' }, { type: 'morph', value: 'Pied' }, { type: 'species', value: 'Leopard Geckos' }],
    });
    expect(requestedParams(fetchMock).get('species_name')).toBe('Ball Pythons,Leopard Geckos');
    expect(requestedParams(fetchMock).get('genes')).toBe('Pied');
  });

  it('leaves species out of equipment searches', async () => {
    const fetchMock = mockFetch();
    await getListingsPage({ category: 'equipment', tags: [{ type: 'species', value: 'Leopard Geckos' }] });
    expect(requestedParams(fetchMock).has('species_name')).toBe(false);
  });

  it('opens a saved search with each species as a header tag', () => {
    expect(parseListingQuery('species_name=Ball%20Pythons').tags).toEqual([{ type: 'species', value: 'Ball Pythons' }]);
    const several = parseListingQuery('species_name=Ball%20Pythons,Leopard%20Geckos&genes=Pied');
    expect(several.tags).toEqual([
      { type: 'species', value: 'Ball Pythons' },
      { type: 'species', value: 'Leopard Geckos' },
      { type: 'morph', value: 'Pied' },
    ]);
    expect(several.filters.species).toBeUndefined();
  });

  it('sends only the filters that are set, with backend names and codes', async () => {
    const fetchMock = mockFetch();
    await getListingsPage({
      search: '  pied ',
      tags: [{ type: 'species', value: 'Ball Pythons' }, { type: 'morph', value: 'Pastel' }, { type: 'morph', value: 'Pied' }],
      filters: {
        sex: ['1.0', 'unsexed'],
        lifeStages: ['adult'], includeLifeStages: true,
        locations: ['taipei'], includeLocations: false,
        diets: [], shippingMethods: ['shipping'], includeShipping: true,
        minPrice: '1000', maxPrice: '', minWeight: '', maxWeight: '500',
      },
      page: 2,
    });
    const params = requestedParams(fetchMock);
    expect(Object.fromEntries(params)).toEqual({
      search: 'pied',
      species_name: 'Ball Pythons',
      genes: 'Pastel,Pied',
      sex: '1.0,unsexed',
      life_stage: 'adult',
      location_exclude: 'TPE', // "exclude" mode flips the parameter name; UI keys become backend codes
      shipping: 'shipping',
      price_min: '1000',
      weight_max: '500',
      page: '2',
    });
  });

  it('asks for the first page with no filters at all', async () => {
    const fetchMock = mockFetch();
    await getListingsPage({});
    expect(Object.fromEntries(requestedParams(fetchMock))).toEqual({ page: '1' });
  });

  it('sends the sort order, but leaves it out of a saved search', async () => {
    const fetchMock = mockFetch();
    await getListingsPage({ ordering: 'recommended', search: 'pied' });
    expect(requestedParams(fetchMock).get('ordering')).toBe('recommended');
    expect(listingQueryString({ ordering: 'recommended', search: 'pied' })).toBe('search=pied');
  });

  it('asks the versioned API for the chosen listing type', async () => {
    const fetchMock = mockFetch();
    await getListingsPage({ category: 'equipment' });
    expect(new URL(fetchMock.mock.calls[0][0]).pathname).toBe('/api/v1/posts/equipment/');
  });

  it('maps API fields to the names the UI uses', async () => {
    mockFetch([{
      id: 7, title: 'Pied', species_name: 'Ball Pythons', location: 'TPE', life_stage: 'adult', age_years: 2,
      size_cm: 90, weight_grams: 800, shipping_methods: ['shipping'], posted_days: 3, genes: ['Pied'],
      seller: { id: 3, username: 'apex', display_name: 'Apex Exotics', seller_rating: 4.9, total_reviews: 12 },
    }], { next: 'http://x/?page=2', count: 30 });
    const { results, count, hasMore } = await getListingsPage({});
    expect(count).toBe(30);
    expect(hasMore).toBe(true);
    expect(results[0]).toMatchObject({
      species: 'Ball Pythons', location: 'taipei', lifeStage: 'adult', ageYears: 2, size: 90, weight: 800,
      shippingMethods: ['shipping'], postedDays: 3, seller: 'Apex Exotics', sellerTag: 'apex', sellerId: 3, rating: 4.9, reviewCount: 12,
    });
  });
});

describe('getSexKey', () => {
  it('turns API sex codes into UI keys, defaulting to unsexed', () => {
    expect(getSexKey('1.0')).toBe('male');
    expect(getSexKey('0.1')).toBe('female');
    expect(getSexKey('unsexed')).toBe('unsexed');
    expect(getSexKey(undefined)).toBe('unsexed');
  });
});

describe('createListing: species', () => {
  afterEach(() => vi.unstubAllGlobals());

  const form = {
    title: ' Skink ', description: 'd', price: '100', category: 'live_animal', sex: 'unsexed', genetics: '',
    lifeStage: 'adult', ageYears: '', weight: '', size: '', diets: [], location: 'taipei', shippingMethods: [],
  };
  const sentBody = async (fields) => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 1 }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    await createListing({ ...form, ...fields });
    return JSON.parse(fetchMock.mock.calls[0][1].body);
  };

  it('sends a species picked from the list by id', async () => {
    const body = await sentBody({ species: '球蟒', speciesId: 3 });
    expect(body.species).toBe(3);
    expect(body).not.toHaveProperty('requested_species');
  });

  it('says the seller confirmed it is not a repost only when they did', async () => {
    expect(await sentBody({ speciesId: 3 })).not.toHaveProperty('confirm_not_duplicate');
    expect((await sentBody({ speciesId: 3, confirmNotDuplicate: true })).confirm_not_duplicate).toBe(true);
  });

  it('passes the confirmation along with the photos', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 1 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await saveListingPhotos(1, 'live_animal', [{ url: 'https://x/a.jpg' }], { confirmNotDuplicate: true });
    expect(fetchMock.mock.calls[0][1].body.get('confirm_not_duplicate')).toBe('true');
    await saveListingPhotos(1, 'live_animal', [{ url: 'https://x/a.jpg' }]);
    expect(fetchMock.mock.calls[1][1].body.has('confirm_not_duplicate')).toBe(false);
  });

  it('sends a typed species as written, for the server to match or review', async () => {
    const body = await sentBody({ species: ' Blue Tongue Skink ', speciesId: null });
    expect(body.requested_species).toBe('Blue Tongue Skink');
    expect(body).not.toHaveProperty('species');
  });
});

describe('createListing and updateListing: the fields sent', () => {
  afterEach(() => vi.unstubAllGlobals());

  const common = { title: 'T', description: 'd', price: '', location: 'taipei', shippingMethods: ['shipping'] };
  const sent = async (action) => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 1 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await action();
    const [url, init] = fetchMock.mock.calls[0];
    return { url, method: init.method, body: JSON.parse(init.body) };
  };

  it('posts exactly the live-animal fields the API accepts, never photos or contact_info', async () => {
    const form = {
      ...common, category: 'live_animal', species: 'Ball Pythons', speciesId: 3, sex: 'female', genetics: ' Pied ',
      lifeStage: 'adult', ageYears: '2', weight: '1500', size: '', diets: ['live'],
    };
    const { url, method, body } = await sent(() => createListing(form));
    expect(method).toBe('POST');
    expect(url).toMatch(/\/posts\/live-animals\/$/);
    expect(Object.keys(body).sort()).toEqual([
      'age_years', 'description', 'diets', 'genetics', 'is_rehoming', 'life_stage', 'location', 'open_to_trades', 'permit_number', 'price',
      'rehoming_reason', 'sex', 'shipping_methods', 'size_cm', 'species', 'title', 'trade_wants', 'weight_grams',
    ]);
    expect(body).toMatchObject({ sex: '0.1', genetics: 'Pied', age_years: 2, weight_grams: 1500, size_cm: null, price: null });
  });

  it('sends a clutch instead of a price and sex, keeping the ids of animals it already had', async () => {
    const form = {
      ...common, price: '9999', category: 'live_animal', species: 'Ball Pythons', speciesId: 3, sex: 'female', genetics: '',
      lifeStage: 'hatchling', ageYears: '', weight: '', size: '', diets: [], isClutch: true,
      clutch: [
        { key: 'a', id: 11, label: ' A ', sex: 'male', genetics: 'Pied ', price: '4500', status: 'sold' },
        { key: 'b', id: null, label: '', sex: 'unsexed', genetics: '', price: '', status: 'available' },
      ],
    };
    const { body } = await sent(() => updateListing(5, form));
    expect(body).not.toHaveProperty('price');
    expect(body.sex).toBe('unsexed');
    expect(body.clutch).toEqual([
      { id: 11, label: 'A', sex: '1.0', genetics: 'Pied', price: 4500, status: 'sold' },
      { label: '', sex: 'unsexed', genetics: '', price: null, status: 'available' },
    ]);
  });

  it('empties the clutch only when switching a clutch listing back to a single animal', async () => {
    const form = {
      ...common, category: 'live_animal', species: 'Ball Pythons', speciesId: 3, sex: 'male', genetics: '',
      lifeStage: 'adult', ageYears: '', weight: '', size: '', diets: [], isClutch: false, clutch: [],
    };
    expect((await sent(() => updateListing(5, form))).body).not.toHaveProperty('clutch');
    expect((await sent(() => updateListing(5, { ...form, wasClutch: true }))).body.clutch).toEqual([]);
  });

  it('sends equipment edits to the equipment endpoint with its own fields', async () => {
    const form = { ...common, category: 'enclosure', equipmentCategory: 'heating', condition: '1' };
    const { url, method, body } = await sent(() => updateListing(7, form));
    expect(method).toBe('PATCH');
    expect(url).toMatch(/\/posts\/equipment\/7\/$/);
    expect(Object.keys(body).sort()).toEqual(['category', 'condition', 'description', 'location', 'open_to_trades', 'price', 'shipping_methods', 'title', 'trade_wants']);
    expect(body).toMatchObject({ category: 'heating', condition: 1 });
  });
});

describe('parseListingQuery: a saved search → marketplace search and filters', () => {
  it('reads back what listingQueryString wrote', () => {
    const query = {
      search: 'pied',
      tags: [{ type: 'species', value: 'Ball Pythons' }, { type: 'morph', value: 'Pastel' }],
      filters: {
        sex: ['0.1'],
        locations: ['taipei', 'taichung'], includeLocations: false,
        lifeStages: ['adult'], includeLifeStages: true,
        minPrice: '1000', maxWeight: '500', minAgeYears: '1.5',
      },
    };
    const parsed = parseListingQuery(listingQueryString(query));
    expect(parsed.search).toBe('pied');
    expect(parsed.tags).toEqual(query.tags);
    expect(parsed.filters).toEqual(query.filters);
  });

  it('returns no filters for an empty query', () => {
    expect(parseListingQuery('')).toEqual({ search: '', tags: [], filters: {} });
  });
});
