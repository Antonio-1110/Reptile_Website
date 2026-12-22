import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const lineSignIn = vi.fn();
vi.mock('../../api/authApi', () => ({ lineSignIn: (...args) => lineSignIn(...args) }));

import LineCallbackPage from './LineCallbackPage';

function visit(search) {
  const replace = vi.fn();
  vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, search, origin: 'https://reptilian.app', replace });
  render(<MemoryRouter><LineCallbackPage /></MemoryRouter>);
  return replace;
}

describe('LineCallbackPage', () => {
  beforeEach(() => {
    sessionStorage.setItem('lineLogin', JSON.stringify({ state: 's1', nonce: 'n1', next: '/posts/7', link: false }));
    lineSignIn.mockReset();
  });
  afterEach(() => vi.restoreAllMocks());

  it('swaps the code for a session and goes back where the visitor was', async () => {
    lineSignIn.mockResolvedValue({ created: false, linked: false });
    const replace = visit('?code=c1&state=s1');

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/posts/7'));
    expect(lineSignIn).toHaveBeenCalledWith({ code: 'c1', redirectUri: 'https://reptilian.app/auth/line/callback', nonce: 'n1' });
  });

  it('offers a new account the chance to choose a username', async () => {
    lineSignIn.mockResolvedValue({ created: true, linked: false });
    const replace = visit('?code=c1&state=s1');

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/choose-username?next=%2Fposts%2F7'));
  });

  it('refuses a callback whose state does not match, without calling the API', async () => {
    visit('?code=c1&state=forged');

    expect(await screen.findByRole('alert')).toHaveTextContent(/expired/);
    expect(lineSignIn).not.toHaveBeenCalled();
  });

  it('shows the error when the server refuses', async () => {
    lineSignIn.mockRejectedValue(new Error("LINE couldn't confirm who you are. Please try again."));
    visit('?code=c1&state=s1');

    expect(await screen.findByRole('alert')).toHaveTextContent("LINE couldn't confirm");
  });
});
