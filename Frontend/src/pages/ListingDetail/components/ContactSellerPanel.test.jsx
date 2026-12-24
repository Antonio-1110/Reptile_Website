import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ContactSellerPanel from './ContactSellerPanel';

const json = (body) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
const contact = { username: 'amy', email: 'amy@example.com' };

describe('ContactSellerPanel feeding video request', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('sends the inquiry with a request for a feeding video when ticked', async () => {
    localStorage.setItem('accessToken', 'token');
    const fetchMock = vi.fn(async (url, options) => json(options?.method === 'POST'
      ? { detail: 'ok', contact } : { contact, already_sent: false, wants_video: false }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ContactSellerPanel listingId={3} category="live_animal" onToast={() => {}} />, { wrapper: MemoryRouter });

    fireEvent.click(screen.getByRole('button', { name: /contact/i }));
    fireEvent.click(await screen.findByRole('checkbox', { name: /Ask for a feeding video/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Send my details' }));

    expect(await screen.findByText(/You asked for a feeding video/)).toBeInTheDocument();
    const [, options] = fetchMock.mock.calls[1];
    expect(JSON.parse(options.body)).toEqual({ wants_video: true });
  });

  it('offers no video request on equipment listings', async () => {
    localStorage.setItem('accessToken', 'token');
    vi.stubGlobal('fetch', vi.fn(async () => json({ contact, already_sent: false })));
    render(<ContactSellerPanel listingId={3} category="equipment" onToast={() => {}} />, { wrapper: MemoryRouter });
    fireEvent.click(screen.getByRole('button', { name: /contact/i }));
    await screen.findByRole('button', { name: 'Send my details' });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('lets a buyer who already wrote ask for a video afterwards', async () => {
    localStorage.setItem('accessToken', 'token');
    const fetchMock = vi.fn(async (url, options) => json(options?.method === 'POST'
      ? { detail: 'ok', contact } : { contact, already_sent: true, wants_video: false }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ContactSellerPanel listingId={3} category="live_animal" onToast={() => {}} />, { wrapper: MemoryRouter });
    fireEvent.click(screen.getByRole('button', { name: /contact/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ask for a feeding video' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/You asked for a feeding video/)).toBeInTheDocument();
  });

  it('sends an optional message to the seller with the inquiry', async () => {
    localStorage.setItem('accessToken', 'token');
    const fetchMock = vi.fn(async (url, options) => json(options?.method === 'POST'
      ? { detail: 'ok', contact } : { contact, already_sent: false, wants_video: false }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ContactSellerPanel listingId={3} category="equipment" onToast={() => {}} />, { wrapper: MemoryRouter });
    fireEvent.click(screen.getByRole('button', { name: /contact/i }));
    fireEvent.change(await screen.findByLabelText('Message to the seller (optional)'), { target: { value: ' Still for sale? ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send my details' }));
    expect((await screen.findByText('Your message:')).querySelector('q')).toHaveTextContent('Still for sale?');
    const [, options] = fetchMock.mock.calls[1];
    expect(JSON.parse(options.body)).toEqual({ wants_video: false, message: 'Still for sale?' });
  });
});
