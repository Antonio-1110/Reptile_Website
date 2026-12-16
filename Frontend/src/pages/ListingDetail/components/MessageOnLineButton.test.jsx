import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MessageOnLineButton from './MessageOnLineButton';

describe('MessageOnLineButton', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks signed-out visitors to sign in, without fetching anything', () => {
    vi.stubGlobal('fetch', vi.fn());
    render(<MessageOnLineButton listingId={3} category="live_animal" />);

    expect(screen.getByText('Sign in to message this seller on LINE.')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('fetches the LINE link only when tapped, then opens LINE', async () => {
    localStorage.setItem('accessToken', 'token');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ line_url: 'https://line.me/R/ti/p/~gecko' }))));
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, assign });
    render(<MessageOnLineButton listingId={3} category="equipment" />);
    expect(fetch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Message seller on LINE/ }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://line.me/R/ti/p/~gecko'));
    const [url, options] = fetch.mock.calls[0];
    expect(url).toMatch(/\/posts\/equipment\/3\/line-chat\/$/);
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe('Bearer token');
  });

  it("shows the server's reason when it refuses", async () => {
    localStorage.setItem('accessToken', 'token');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ detail: "You've messaged a lot of sellers today." }), { status: 429 },
    )));
    render(<MessageOnLineButton listingId={3} category="live_animal" />);

    fireEvent.click(screen.getByRole('button', { name: /Message seller on LINE/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent("messaged a lot of sellers");
  });
});
