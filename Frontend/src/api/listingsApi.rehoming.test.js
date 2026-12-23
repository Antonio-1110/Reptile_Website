import { afterEach, describe, expect, it, vi } from 'vitest';
import { createListing, getListingsPage } from './listingsApi';

const form = {
  title: 'Gecko', description: 'd', price: '500', category: 'live_animal', speciesId: 3, species: '', sex: 'unsexed',
  genetics: '', lifeStage: 'adult', ageYears: '', weight: '', size: '', diets: [], location: 'taipei', shippingMethods: [],
};

describe('rehoming listings', () => {
  afterEach(() => vi.unstubAllGlobals());

  const sentBody = async (fields) => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: 1 }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    await createListing({ ...form, ...fields });
    return JSON.parse(fetchMock.mock.calls[0][1].body);
  };

  it('sends a rehoming without a price, with its reason', async () => {
    const body = await sentBody({ isRehoming: true, rehomingReason: 'moving' });
    expect(body).toMatchObject({ is_rehoming: true, rehoming_reason: 'moving', price: null });
  });

  it('sends a listing for sale with its price and no reason', async () => {
    const body = await sentBody({ isRehoming: false, rehomingReason: 'moving' });
    expect(body).toMatchObject({ is_rehoming: false, rehoming_reason: '', price: 500 });
  });

  it('asks only for rehoming listings in the rehoming section, and reads the flag back', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      results: [{ id: 4, title: 'Free gecko', price: '0.00', is_rehoming: true, rehoming_reason: 'time' }], count: 1, next: null,
    }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { results } = await getListingsPage({ rehoming: true });
    expect(new URL(fetchMock.mock.calls[0][0]).searchParams.get('rehoming')).toBe('true');
    expect(results[0]).toMatchObject({ isRehoming: true, rehomingReason: 'time' });
    await getListingsPage({});
    expect(new URL(fetchMock.mock.calls[1][0]).searchParams.has('rehoming')).toBe(false);
  });
});
