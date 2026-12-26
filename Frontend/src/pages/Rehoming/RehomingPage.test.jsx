import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RehomingPage from './RehomingPage';

const page = (results, next = null) => new Response(JSON.stringify({ results, count: results.length, next }), { status: 200 });
const renderPage = () => render(<MemoryRouter><RehomingPage /></MemoryRouter>);

describe('RehomingPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('lists animals looking for a home as free, adopted ones as adopted', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => page([
      { id: 4, title: 'Leopard gecko needs a home', price: '0.00', genes: [], is_rehoming: true, status: 'available', location: 'TPE', seller: { id: 2, username: 'mei' } },
      { id: 5, title: 'Corn snake', price: '0.00', genes: [], is_rehoming: true, status: 'sold', location: 'TPE', seller: { id: 2, username: 'mei' } },
    ])));
    renderPage();
    expect(await screen.findByRole('link', { name: 'Leopard gecko needs a home' })).toHaveAttribute('href', '/posts/4');
    expect(screen.getAllByText('Free')).toHaveLength(2);
    expect(screen.getByText('Adopted')).toBeInTheDocument();
    expect(screen.queryByText('NT$0')).not.toBeInTheDocument();
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get('rehoming')).toBe('true');
  });

  it('says when no animal is waiting, and asks visitors to sign in before rehoming one', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => page([])));
    renderPage();
    expect(await screen.findByText('No animals are waiting for a new home right now.')).toBeInTheDocument();
    // Once in the page header and again as the empty list's next step.
    const signInLinks = screen.getAllByRole('link', { name: 'Sign in to rehome an animal' });
    expect(signInLinks).toHaveLength(2);
    signInLinks.forEach((link) => expect(link).toHaveAttribute('href', '/signin?next=%2Fpostinput%3Frehoming%3D1'));
  });

  it('opens the listing form as a rehoming for signed-in owners', async () => {
    localStorage.setItem('accessToken', 'a');
    vi.stubGlobal('fetch', vi.fn(async () => page([])));
    renderPage();
    expect(await screen.findByRole('link', { name: 'Rehome an animal' })).toHaveAttribute('href', '/postinput?rehoming=1');
  });

  it('offers a retry when the animals could not be loaded', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
    renderPage();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again|retry/i })).toBeInTheDocument();
  });
});
