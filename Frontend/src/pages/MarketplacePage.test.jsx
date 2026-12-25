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

  it('has no button for equipment, which searches cannot be saved for', async () => {
    renderAt('/marketplace?category=equipment');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('button', { name: 'Save this search' })).not.toBeInTheDocument();
  });
});
