import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

async function renderButton(channelId, props = {}) {
  vi.resetModules();
  vi.stubEnv('VITE_LINE_CHANNEL_ID', channelId);
  const { default: LineSignInButton } = await import('./LineSignInButton');
  return render(<LineSignInButton {...props} />);
}

describe('LineSignInButton', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('shows nothing until a LINE channel is configured', async () => {
    const { container } = await renderButton('');
    expect(container).toBeEmptyDOMElement();
  });

  it("sends the visitor to LINE's sign-in page", async () => {
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, origin: 'http://localhost:3000', assign });

    await renderButton('1650000000', { next: '/posts/2' });
    fireEvent.click(screen.getByRole('button', { name: /Continue with LINE/ }));

    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign.mock.calls[0][0]).toMatch(/^https:\/\/access\.line\.me\/oauth2\/v2\.1\/authorize\?/);
    expect(JSON.parse(sessionStorage.getItem('lineLogin')).next).toBe('/posts/2');
  });

  it('can show its own divider and a custom label', async () => {
    await renderButton('1650000000', { showDivider: true, label: 'Link my LINE account' });
    expect(screen.getByText('or')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Link my LINE account/ })).toBeInTheDocument();
  });
});
