import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import StaffPage from './StaffPage';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

// Answers by path, so the order components ask in doesn't matter.
function stubApi(routes) {
  const fetchMock = vi.fn(async (url, options = {}) => {
    const path = new URL(url, 'http://test').pathname.replace(/^.*\/v1/, '');
    const handler = routes[`${options.method || 'GET'} ${path}`];
    if (!handler) return json({ detail: 'Not found.' }, 404);
    return typeof handler === 'function' ? handler(options) : json(handler);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const dashboard = {
  accounts: { total: 12, new_today: 1, new_week: 3, commercial: 2, suspended: 0 },
  listings: { for_sale: 40, new_today: 2, new_week: 9, hidden: 1 },
  inquiries_week: 5,
  queues: { reports: 2, species_requests: 0, applications: 1, payments: 0, payouts: 0, disputes: 0, shill_flags: 0 },
  series: { accounts: [{ day: '2026-12-21', count: 1 }], listings: [{ day: '2026-12-21', count: 2 }] },
};

const renderAt = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes><Route path="/staff/*" element={<StaffPage />} /></Routes>
  </MemoryRouter>,
);

describe('StaffPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it('shows ordinary accounts a not-found page and asks the server nothing about staff', async () => {
    localStorage.setItem('accessToken', 'a');
    const fetchMock = stubApi({ 'GET /auth/me/': { id: 1, username: 'buyer', is_staff: false } });
    renderAt('/staff');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/staff/'))).toBe(false);
  });

  it('asks staff for their authenticator code, then shows the dashboard with the staff session attached', async () => {
    localStorage.setItem('accessToken', 'a');
    const fetchMock = stubApi({
      'GET /auth/me/': { id: 2, username: 'mod', is_staff: true },
      'GET /staff/2fa/': { required: true, set_up: true },
      'POST /staff/2fa/verify/': { session: 'signed-session', hours: 8 },
      'GET /staff/dashboard/': (options) => (options.headers['X-Staff-Session'] === 'signed-session' ? json(dashboard) : json({ detail: 'no' }, 403)),
    });
    renderAt('/staff');

    fireEvent.change(await screen.findByLabelText('6-digit code from the app'), { target: { value: '123 456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /2\s*Reports/ })).toHaveAttribute('href', '/staff/reports');
    const verify = fetchMock.mock.calls.find(([url]) => String(url).includes('/2fa/verify/'));
    expect(JSON.parse(verify[1].body)).toEqual({ code: '123456' });
  });

  it('asks for a new code when the staff session has expired', async () => {
    localStorage.setItem('accessToken', 'a');
    sessionStorage.setItem('staffSession', 'old');
    stubApi({
      'GET /auth/me/': { id: 2, username: 'mod', is_staff: true },
      'GET /staff/dashboard/': () => json({ detail: 'Confirm your sign-in code to use the staff page.' }, 403),
      'GET /staff/2fa/': { required: true, set_up: true },
    });
    renderAt('/staff');
    expect(await screen.findByLabelText('6-digit code from the app')).toBeInTheDocument();
    expect(sessionStorage.getItem('staffSession')).toBeNull();
  });
});
