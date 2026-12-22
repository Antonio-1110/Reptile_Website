import { afterEach, describe, expect, it, vi } from 'vitest';
import { authFetch, googleSignIn, isLoggedIn, login, logout } from './authApi';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

describe('authFetch', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the pointer to the listing a repost repeats, out of the field errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({
      detail: 'You already have this listing.', duplicate_of: [{ id: 7, category: 'equipment', title: 'Tank' }],
    }, 400)));
    const error = await authFetch('/x/').catch((caught) => caught);
    expect(error.message).toBe('You already have this listing.');
    expect(error.duplicateOf).toEqual({ id: 7, category: 'equipment', title: 'Tank' });
    expect(error.fields).toEqual({});
  });

  it('turns DRF field errors into error.fields and a readable message', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ username: ['A user with that username already exists.'] }, 400)));
    const error = await authFetch('/x/').catch((caught) => caught);
    expect(error.status).toBe(400);
    expect(error.fields).toEqual({ username: 'A user with that username already exists.' });
    expect(error.message).toBe('A user with that username already exists.');
  });

  it('uses "detail" as the message', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ detail: 'Nope.' }, 403)));
    const error = await authFetch('/x/').catch((caught) => caught);
    expect(error.message).toBe('Nope.');
  });

  it('refreshes an expired access token once and retries', async () => {
    localStorage.setItem('accessToken', 'old');
    localStorage.setItem('refreshToken', 'refresh-me');
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ detail: 'expired' }, 401))
      .mockResolvedValueOnce(json({ access: 'new' }))
      .mockResolvedValueOnce(json({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(authFetch('/x/')).resolves.toEqual({ ok: true });
    expect(localStorage.getItem('accessToken')).toBe('new');
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Bearer new');
  });

  it('keeps the session when another tab already used the refresh token', async () => {
    localStorage.setItem('accessToken', 'old');
    localStorage.setItem('refreshToken', 'used-elsewhere');
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ detail: 'expired' }, 401))
      .mockImplementationOnce(async () => {
        // The other tab finished its refresh while this one was waiting.
        localStorage.setItem('accessToken', 'from-other-tab');
        localStorage.setItem('refreshToken', 'rotated');
        return json({ detail: 'Token is blacklisted' }, 401);
      })
      .mockResolvedValueOnce(json({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(authFetch('/x/')).resolves.toEqual({ ok: true });
    expect(fetchMock.mock.calls[2][1].headers.Authorization).toBe('Bearer from-other-tab');
    expect(localStorage.getItem('refreshToken')).toBe('rotated');
  });

  it('does not set a JSON content type on FormData uploads', async () => {
    const fetchMock = vi.fn(async () => json({}));
    vi.stubGlobal('fetch', fetchMock);
    await authFetch('/x/', { method: 'POST', body: new FormData() });
    expect(fetchMock.mock.calls[0][1].headers['Content-Type']).toBeUndefined();
  });
});

describe('login / logout', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('stores both tokens on login and clears them on logout', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ access: 'a', refresh: 'r' })));
    await login('user', 'pass');
    expect(isLoggedIn()).toBe(true);
    await logout();
    expect(isLoggedIn()).toBe(false);
    expect(localStorage.getItem('refreshToken')).toBeNull();
  });

  it('retires the refresh token on the server when logging out', async () => {
    localStorage.setItem('accessToken', 'a');
    localStorage.setItem('refreshToken', 'r');
    const fetchMock = vi.fn(async () => json({}));
    vi.stubGlobal('fetch', fetchMock);
    await logout();
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/auth\/logout\/$/);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ refresh: 'r' });
  });

  it('still logs out locally when the server cannot be reached', async () => {
    localStorage.setItem('accessToken', 'a');
    localStorage.setItem('refreshToken', 'r');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await logout();
    expect(isLoggedIn()).toBe(false);
  });
});

describe('googleSignIn', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('stores the tokens and says whether the account is new', async () => {
    const fetchMock = vi.fn(async () => json({ access: 'a', refresh: 'r', created: true }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await googleSignIn('google-id-token')).toBe(true);
    expect(isLoggedIn()).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/auth\/google\/$/);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ credential: 'google-id-token' });
  });

  it('reports a returning user as not new', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ access: 'a', refresh: 'r', created: false })));
    expect(await googleSignIn('google-id-token')).toBe(false);
  });
});
