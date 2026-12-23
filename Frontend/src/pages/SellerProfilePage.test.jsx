import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SellerProfilePage from './SellerProfilePage';

const profile = {
  id: 7, username: 'gecko_garden', display_name: 'Gecko Garden', is_commercial: true, verified_seller: true,
  seller_rating: 4.8, total_reviews: 3, bio: 'Leopard geckos', member_since: '2025-01-01T00:00:00Z',
  live_animal_count: 0, equipment_count: 0, follower_count: 2, is_following: false, is_own: false,
  shop: {
    banner_url: 'https://cdn.example.com/banner.webp',
    story: 'We hatch about 40 geckos a year.',
    breeding_animals: [{ id: 1, name: 'Mango', species: 'Leopard gecko', morph: 'Tangerine', sex: 'male', note: '', photo_url: null }],
  },
};

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function renderAt(path, body) {
  const fetchMock = vi.fn(async (url) => {
    if (String(url).includes('/sellers/')) return new Response(JSON.stringify(body));
    if (String(url).includes('/reviews/')) return new Response(JSON.stringify({ results: [], count: 0, next: null }));
    return new Response(JSON.stringify({ results: [], count: 0, next: null }));
  });
  vi.stubGlobal('fetch', fetchMock);
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/:handle" element={<><SellerProfilePage username={path.slice(2)} /><Where /></>} />
      </Routes>
    </MemoryRouter>,
  );
  return fetchMock;
}

describe('SellerProfilePage as a shop page', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('loads the shop by username and shows its banner, story, breeding animals and short link', async () => {
    const fetchMock = renderAt('/@gecko_garden', profile);
    expect(await screen.findByRole('heading', { name: 'Gecko Garden' })).toBeInTheDocument();
    expect(String(fetchMock.mock.calls[0][0])).toContain('/sellers/by-username/gecko_garden/');
    expect(screen.getByRole('img', { name: "Gecko Garden's shop banner" })).toHaveAttribute('src', profile.shop.banner_url);
    expect(screen.getByText('We hatch about 40 geckos a year.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Mango/ })).toBeInTheDocument();
    expect(screen.getByText('Leopard gecko · Tangerine')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Mango.*Male/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /\/@gecko_garden$/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Share on LINE' }).getAttribute('href')).toContain(encodeURIComponent('/s/shops/gecko_garden'));
    expect(screen.queryByRole('link', { name: 'Edit shop page' })).not.toBeInTheDocument();
  });

  it('offers the seller a link to edit their own shop', async () => {
    renderAt('/@gecko_garden', { ...profile, is_own: true });
    expect(await screen.findByRole('link', { name: 'Edit shop page' })).toHaveAttribute('href', '/my-shop');
  });

  it('moves an old username to the current short link', async () => {
    renderAt('/@old_geckos', profile);
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/@gecko_garden'));
  });

  it('says when there is no such shop', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    render(<MemoryRouter><SellerProfilePage username="nobody" /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'Seller not found' })).toBeInTheDocument();
  });
});
