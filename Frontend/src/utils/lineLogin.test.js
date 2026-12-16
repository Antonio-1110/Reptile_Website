import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

async function load(channelId = '1650000000') {
  vi.resetModules();
  vi.stubEnv('VITE_LINE_CHANNEL_ID', channelId);
  return import('./lineLogin');
}

describe('lineLogin', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.unstubAllEnvs());

  it('is off without a channel ID', async () => {
    const { lineLoginEnabled } = await load('');
    expect(lineLoginEnabled()).toBe(false);
  });

  it("builds LINE's authorize URL with a fresh state and nonce it remembers", async () => {
    const { buildLineLoginUrl } = await load();
    const url = new URL(buildLineLoginUrl({ next: '/posts/3', language: 'zh' }));

    expect(url.origin + url.pathname).toBe('https://access.line.me/oauth2/v2.1/authorize');
    expect(url.searchParams.get('client_id')).toBe('1650000000');
    expect(url.searchParams.get('redirect_uri')).toBe(`${window.location.origin}/auth/line/callback`);
    expect(url.searchParams.get('scope')).toContain('openid');
    expect(url.searchParams.get('ui_locales')).toBe('zh-TW');
    const saved = JSON.parse(sessionStorage.getItem('lineLogin'));
    expect(saved).toMatchObject({ next: '/posts/3', link: false });
    expect(url.searchParams.get('state')).toBe(saved.state);
    expect(url.searchParams.get('nonce')).toBe(saved.nonce);
    expect(saved.state).toMatch(/^[0-9a-f]{32}$/);
    expect(saved.nonce).not.toBe(saved.state);
  });

  it('accepts a callback that matches the attempt, once', async () => {
    const { buildLineLoginUrl, readLineCallback } = await load();
    const state = new URL(buildLineLoginUrl({ next: '/orders', link: true })).searchParams.get('state');
    const { nonce } = JSON.parse(sessionStorage.getItem('lineLogin'));

    expect(readLineCallback(`?code=abc&state=${state}`)).toEqual({ code: 'abc', nonce, next: '/orders', link: true });
    // Reopening the same callback URL is refused: the attempt was used up.
    expect(readLineCallback(`?code=abc&state=${state}`).error).toBe('invalid');
  });

  it('refuses a callback with a state this tab never made', async () => {
    const { buildLineLoginUrl, readLineCallback } = await load();
    buildLineLoginUrl();

    expect(readLineCallback('?code=abc&state=forged')).toEqual({ error: 'invalid', next: '/', link: false });
  });

  it('reports a sign-in cancelled at LINE', async () => {
    const { buildLineLoginUrl, readLineCallback } = await load();
    buildLineLoginUrl({ next: '/saved' });

    expect(readLineCallback('?error=access_denied&state=x')).toMatchObject({ error: 'denied', next: '/saved' });
  });
});
