import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HatchPlanDetailPage from './HatchPlanDetailPage';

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

const plan = {
  id: 5, title: 'Pastel het Pied × Pied', species: 1, species_name: 'Ball Python', female: 'Pastel het Pied', male: 'Pied',
  description: 'About six eggs', expected_hatch: '2027-05-01', price_from: '3000.00', price_to: '12000.00', location: 'TPE',
  max_spots: null, status: 'planned', breeder: 'apex', breeder_id: 4, queue_count: 1, is_mine: false, my_spot: null,
  created_at: '2026-12-20T00:00:00Z',
};

const renderPage = () => render(<MemoryRouter><HatchPlanDetailPage planId={5} /></MemoryRouter>);

describe('HatchPlanDetailPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('asks visitors to sign in before joining', async () => {
    stubApi({ 'GET /hatch-plans/5/': plan });
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Pastel het Pied × Pied' })).toBeInTheDocument();
    expect(screen.getByText('1 in line')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in to join the waitlist' })).toBeInTheDocument();
  });

  it('lets a buyer join with a note and shows their place in line', async () => {
    localStorage.setItem('accessToken', 'a');
    const fetchMock = stubApi({
      'GET /hatch-plans/5/': plan,
      'POST /hatch-plans/5/waitlist/': () => json({ ...plan, queue_count: 2, my_spot: { status: 'waiting', position: 2, note: 'A female', offer_message: '', listing: null, joined_at: '2026-12-21T00:00:00Z' } }, 201),
    });
    renderPage();
    fireEvent.change(await screen.findByLabelText(/What are you hoping for/), { target: { value: 'A female' } });
    fireEvent.click(screen.getByRole('button', { name: 'Join the waitlist' }));
    expect(await screen.findByText("You're number 2 in line")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leave the waitlist' })).toBeInTheDocument();
    const [, options] = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(options.body)).toEqual({ note: 'A female' });
  });

  it('shows a buyer the offer and its listing', async () => {
    localStorage.setItem('accessToken', 'a');
    stubApi({
      'GET /hatch-plans/5/': { ...plan, my_spot: { status: 'offered', position: 1, note: '', offer_message: 'She is yours', listing: { title: 'Pied female', path: '/posts/9' }, joined_at: '2026-12-21T00:00:00Z' } },
    });
    renderPage();
    expect(await screen.findByText('The breeder has a baby for you.')).toBeInTheDocument();
    expect(screen.getByText('She is yours')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See the listing: Pied female' })).toHaveAttribute('href', '/posts/9');
  });

  it('shows the breeder the queue in order and sends an offer', async () => {
    localStorage.setItem('accessToken', 'a');
    const fetchMock = stubApi({
      'GET /hatch-plans/5/': { ...plan, is_mine: true },
      'GET /hatch-plans/5/waitlist/': [
        { id: 11, buyer: 'mei', note: 'A female', status: 'waiting', position: 1, offer_message: '', listing: null, offered_at: null, created_at: '2026-12-21T00:00:00Z' },
      ],
      'GET /posts/live-animals/mine/': { results: [{ id: 9, title: 'Pied female', status: 'available', created_at: '2026-12-22' }], next: null },
      'GET /posts/equipment/mine/': { results: [], next: null },
      'POST /waitlist-spots/11/offer/': () => json({ id: 11, buyer: 'mei', note: 'A female', status: 'offered', position: null, offer_message: 'Yours', listing: { title: 'Pied female', path: '/posts/9' }, offered_at: '2026-12-23T00:00:00Z', created_at: '2026-12-21T00:00:00Z' }),
    });
    renderPage();
    expect(await screen.findByText('@mei')).toBeInTheDocument();
    expect(screen.getByText('#1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Join the waitlist' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Offer a baby' }));
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Yours' } });
    fireEvent.change(await screen.findByLabelText(/Point to one of your listings/), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send offer' }));
    expect(await screen.findByText('Offered')).toBeInTheDocument();
    expect(screen.getByText('#1')).toBeInTheDocument();
    const [, options] = fetchMock.mock.calls.find(([url, init]) => init?.method === 'POST' && url.includes('offer'));
    expect(JSON.parse(options.body)).toEqual({ message: 'Yours', listing_id: 9 });
  });
});
