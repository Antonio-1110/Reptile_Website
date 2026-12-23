import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ListingEditorPage from './ListingEditorPage';

const json = (body) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });

describe('ListingEditorPage "List another like this"', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('starts a new listing from another one, without its photos', async () => {
    localStorage.setItem('accessToken', 'token');
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const path = new URL(url, 'http://test').pathname;
      if (path.endsWith('/posts/live-animals/5/')) {
        return json({
          id: 5, title: 'Pastel ball python', description: 'Eats f/t', price: '3500.00', species: 1, species_name: 'Ball Python',
          sex: 'F', life_stage: 'juvenile', location: 'TPE', image: 'https://example.com/a.jpg', gallery: ['https://example.com/a.jpg'],
          clutch: [], diets: [], shipping_methods: [],
        });
      }
      if (path.endsWith('/account/profile/')) return json({ remaining_post_count: 3, max_post_count: 5 });
      return json([]);
    }));
    render(<ListingEditorPage copyId="5" editCategory="live_animal" />, { wrapper: MemoryRouter });

    expect(await screen.findByText(/Copied the details of "Pastel ball python"/)).toBeInTheDocument();
    expect(screen.getByDisplayValue('Pastel ball python')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Eats f/t')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /a\.jpg/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Create');
  });
});
