import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WantedDetailPage from './WantedDetailPage';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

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

const ad = {
  id: 7, title: 'Clown ball python', description: 'Female', species: 1, species_name: 'Ball Python', budget_max: '5000.00',
  location: 'TPE', status: 'open', buyer: 'mei', reply_count: 0, is_mine: false, replied: false, created_at: '2026-12-20T00:00:00Z',
};

const renderPage = () => render(<MemoryRouter><WantedDetailPage adId={7} /></MemoryRouter>);

describe('WantedDetailPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('lets a signed-in seller reply with one of their listings', async () => {
    localStorage.setItem('accessToken', 'a');
    const fetchMock = stubApi({
      'GET /wanted/7/': ad,
      'GET /posts/live-animals/mine/': { results: [{ id: 3, title: 'Clown female', status: 'available', created_at: '2026-12-01' }], next: null },
      'GET /posts/equipment/mine/': { results: [], next: null },
      'POST /wanted/7/replies/': () => json({ id: 1 }, 201),
    });
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Clown ball python' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Write a message to the buyer.');

    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'I have one' } });
    fireEvent.change(await screen.findByLabelText(/Point to one of your listings/), { target: { value: 'live_animal-3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    expect(await screen.findByText('You replied to this wanted ad.')).toBeInTheDocument();
    const [, options] = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(options.body)).toEqual({ message: 'I have one', listing_type: 'live_animal', listing_id: 3 });
  });

  it('shows the buyer their replies instead of a reply form', async () => {
    localStorage.setItem('accessToken', 'a');
    stubApi({
      'GET /wanted/7/': { ...ad, is_mine: true, reply_count: 1 },
      'GET /wanted/7/replies/': [{ id: 1, seller: 'apex', seller_id: 4, message: 'Got one', listing: { title: 'Clown', path: '/posts/3' }, created_at: '2026-12-21T00:00:00Z' }],
    });
    renderPage();
    expect(await screen.findByText('Got one')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See their listing: Clown' })).toHaveAttribute('href', '/posts/3');
    expect(screen.queryByRole('button', { name: 'Send reply' })).not.toBeInTheDocument();
  });

  it('lets a signed-in visitor report an ad, but not its owner', async () => {
    localStorage.setItem('accessToken', 'a');
    const fetchMock = stubApi({
      'GET /wanted/7/': ad,
      'GET /posts/live-animals/mine/': { results: [], next: null },
      'GET /posts/equipment/mine/': { results: [], next: null },
      'POST /wanted/7/report/': () => json({ detail: 'Thanks, we will look into it.' }),
    });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Report this wanted ad' }));
    fireEvent.click(screen.getByRole('radio', { name: /Scam/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByText('Thanks, we will look into it.')).toBeInTheDocument();
    const [, options] = fetchMock.mock.calls.find(([url, init]) => init?.method === 'POST' && String(url).includes('/report/'));
    expect(JSON.parse(options.body)).toEqual({ reason: 'scam', details: '' });
  });

  it('offers no report button on your own ad', async () => {
    localStorage.setItem('accessToken', 'a');
    stubApi({ 'GET /wanted/7/': { ...ad, is_mine: true }, 'GET /wanted/7/replies/': [] });
    renderPage();
    await screen.findByRole('heading', { name: 'Clown ball python' });
    expect(screen.queryByRole('button', { name: 'Report this wanted ad' })).not.toBeInTheDocument();
  });
});

