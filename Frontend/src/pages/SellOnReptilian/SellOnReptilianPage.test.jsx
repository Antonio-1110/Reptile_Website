import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SellOnReptilianPage from './SellOnReptilianPage';

const plans = [
  { id: 'hobbyist', max_post_count: 5, max_images_per_post: 3, can_start_auction: false, monthly_price: null },
  { id: 'commercial', max_post_count: 50, max_images_per_post: 10, can_start_auction: true, monthly_price: '299.00' },
];

function renderPage(response = new Response(JSON.stringify(plans), { status: 200 })) {
  vi.stubGlobal('fetch', vi.fn(async () => response));
  render(<SellOnReptilianPage />, { wrapper: ({ children }) => <MemoryRouter>{children}</MemoryRouter> });
}

describe('SellOnReptilianPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('shows the limits of each plan from the API', async () => {
    renderPage();
    expect(await screen.findByText('Up to 50 listings')).toBeInTheDocument();
    expect(screen.getByText('Up to 5 listings')).toBeInTheDocument();
    expect(screen.getByText('Free for now')).toBeInTheDocument();
  });

  it('invites visitors without an account to register first', async () => {
    renderPage();
    await screen.findByText('Up to 5 listings');
    expect(screen.getAllByRole('link', { name: 'Create a free account' })[0]).toHaveAttribute('href', '/signin?mode=register&next=/sell');
    expect(screen.getByRole('link', { name: 'Apply for a Commercial account' })).toHaveAttribute('href', '/upgrade?apply=commercial');
  });

  it('sends signed-in sellers straight to the application', async () => {
    localStorage.setItem('accessToken', 'token');
    renderPage();
    await screen.findByText('Up to 5 listings');
    expect(screen.getAllByRole('link', { name: 'Apply for a Commercial account' })[0]).toHaveAttribute('href', '/upgrade?apply=commercial');
    expect(screen.getByRole('link', { name: 'List an animal' })).toHaveAttribute('href', '/postinput');
    expect(screen.queryByRole('link', { name: 'Create a free account' })).not.toBeInTheDocument();
  });

  it('says so when the plans cannot be loaded', async () => {
    renderPage(new Response('{}', { status: 500 }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load the plans right now.');
  });
});
