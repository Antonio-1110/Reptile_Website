import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readMarketplaceSearch } from '../utils/marketplaceSearch';
import MarketplacePage from './MarketplacePage';

function Marketplace() {
  const { search } = useLocation();
  const { term, tags } = readMarketplaceSearch(search);
  return <><output aria-label="url">{search}</output><MarketplacePage searchTerm={term} searchTags={tags} /></>;
}

function SignIn() {
  const { search } = useLocation();
  return <output aria-label="next">{new URLSearchParams(search).get('next')}</output>;
}

const renderAt = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/marketplace" element={<Marketplace />} />
      <Route path="/signin" element={<SignIn />} />
    </Routes>
  </MemoryRouter>,
);
const listingRequests = () => fetch.mock.calls.map(([url]) => new URL(url)).filter((url) => url.pathname.endsWith('/live-animals/'));

describe('Saving a search', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ results: [], count: 0, next: null }), { status: 200 })));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('asks for a search first when there is nothing to save', async () => {
    renderAt('/marketplace');
    fireEvent.click(await screen.findByRole('button', { name: 'Save this search' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Search or pick a filter first');
  });

  it('goes to sign in and comes back to the same search and filters', async () => {
    const start = renderAt(`/marketplace?search=pied&filters=${encodeURIComponent('sex=female&price_max=9000')}`);
    // The filters are read once, then leave the URL.
    await waitFor(() => expect(screen.getByLabelText('url')).toHaveTextContent('?search=pied'));
    expect(screen.getByLabelText('url').textContent).not.toContain('filters');
    fireEvent.click(screen.getByRole('button', { name: 'Save this search' }));
    const next = screen.getByLabelText('next').textContent;
    start.unmount();

    fetch.mockClear();
    localStorage.setItem('accessToken', 'a');
    renderAt(next);
    await waitFor(() => expect(listingRequests().length).toBeGreaterThan(0));
    for (const { searchParams } of listingRequests()) {
      expect(searchParams.get('search')).toBe('pied');
      expect(searchParams.get('sex')).toBe('female');
      expect(searchParams.get('price_max')).toBe('9000');
    }

    fireEvent.click(screen.getByRole('button', { name: 'Save this search' }));
    expect(await screen.findByRole('link', { name: 'Manage saved searches' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('saves an equipment search as one', async () => {
    localStorage.setItem('accessToken', 'a');
    renderAt(`/marketplace?category=equipment&filters=${encodeURIComponent('category=heating&condition=2')}`);
    await waitFor(() => expect(screen.getByLabelText('url').textContent).toBe('?category=equipment'));
    fireEvent.click(screen.getByRole('button', { name: 'Save this search' }));
    await screen.findByRole('link', { name: 'Manage saved searches' });
    const [, { body }] = fetch.mock.calls.find(([url, options]) => url.endsWith('/saved-searches/') && options.method === 'POST');
    expect(JSON.parse(body)).toEqual({ query: 'category=heating&condition=2', name: '', listing_type: 'equipment' });
  });

  it('opens a saved equipment search on the equipment side, with its filters', async () => {
    localStorage.setItem('accessToken', 'a');
    const saved = { id: 4, name: 'Heat', listing_type: 'equipment', query: 'category=heating&search=lamp', created_at: '2026-12-26T00:00:00Z' };
    fetch.mockImplementation(async (url) => new Response(JSON.stringify({ results: String(url).includes('/saved-searches/') ? [saved] : [], count: 0, next: null }), { status: 200 }));
    renderAt('/marketplace?saved=4');
    await waitFor(() => expect(screen.getByLabelText('url').textContent).toBe('?category=equipment&search=lamp'));
    expect(await screen.findByRole('button', { name: 'Update saved search' })).toBeInTheDocument();
    await waitFor(() => {
      const { searchParams } = fetch.mock.calls.map(([url]) => new URL(url)).filter((url) => url.pathname.endsWith('/posts/equipment/')).at(-1);
      expect(searchParams.get('category')).toBe('heating');
    });
  });
});
