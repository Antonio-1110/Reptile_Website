import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MyPassportsPage from './MyPassportsPage';
import PassportPage from './PassportPage';

const json = (body, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status });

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

const base = {
  code: 'AB23CD45', name: 'BP-26-01', species: 1, species_name: 'Ball Python', sex: '0.1', genetics: 'Pastel/het Pied',
  hatch_date: '2026-06-01', sire: 'SIRE2345', dam: null, sire_note: '', dam_note: 'Clown female, imported',
  origin_note: '', care_notes: 'Frozen hoppers every 7 days', photo: '', listing: null, listing_info: null,
  is_public: true, bred_by: { id: 4, username: 'apex' }, is_mine: false, keepers: 2, last_fed: '2026-12-20',
  sire_info: { code: 'SIRE2345', name: 'Big male', sex: '1.0', genetics: 'Pastel' }, dam_info: null,
  entries: [
    { id: 9, kind: 'fed', date: '2026-12-20', food: 'Frozen hopper', weight_grams: null, note: '', recorded_by_role: 'keeper', can_delete: true },
    { id: 8, kind: 'shed', date: '2026-11-02', food: '', weight_grams: null, note: '', recorded_by_role: 'breeder', can_delete: false },
  ],
  entry_count: 2, offspring: [], open_transfer: null,
};

describe('PassportPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('shows a buyer the parents, breeder and log without the keeper tools', async () => {
    stubApi({ 'GET /passports/AB23CD45/': base });
    render(<MemoryRouter><PassportPage code="AB23CD45" /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'BP-26-01' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '@apex' })).toHaveAttribute('href', '/sellers/4');
    expect(screen.getByRole('link', { name: /Big male/ })).toHaveAttribute('href', '/passports/SIRE2345');
    expect(screen.getByText('Clown female, imported')).toBeInTheDocument();
    expect(screen.getByText('Breeder')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'QR code for passport AB23CD45' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add to log' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Make a hand-over link' })).not.toBeInTheDocument();
  });

  it('shows a buyer no log at all when nothing was logged, and tells the keeper it is optional', async () => {
    stubApi({ 'GET /passports/AAAA2222/': { ...base, entries: [], entry_count: 0 } });
    const { unmount } = render(<MemoryRouter><PassportPage code="AAAA2222" /></MemoryRouter>);
    expect(await screen.findByText('Clown female, imported')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /^Log/ })).toBeNull();
    unmount();

    stubApi({ 'GET /passports/AAAA2222/': { ...base, is_mine: true, entries: [], entry_count: 0 } });
    render(<MemoryRouter><PassportPage code="AAAA2222" /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'Log (optional)' })).toBeInTheDocument();
  });

  it('lets the keeper make a hand-over link for the buyer', async () => {
    localStorage.setItem('accessToken', 'a');
    stubApi({
      'GET /passports/AB23CD45/': { ...base, is_mine: true },
      'POST /passports/AB23CD45/transfer/': () => json({ token: 'tok123', expires_at: '2027-01-06T00:00:00Z' }, 201),
    });
    render(<MemoryRouter><PassportPage code="AB23CD45" /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Make a hand-over link' }));
    expect(await screen.findByDisplayValue(/\/passports\/claim\/tok123$/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'QR code to accept this passport' })).toBeInTheDocument();
  });
});

describe('MyPassportsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('logs one feeding for every ticked animal', async () => {
    localStorage.setItem('accessToken', 'a');
    const rows = [
      { ...base, code: 'AAAA2222', name: 'Tub 1', is_mine: true, entries: null },
      { ...base, code: 'BBBB3333', name: 'Tub 2', is_mine: true, last_fed: null, entries: null },
    ];
    const fetchMock = stubApi({
      'GET /passports/': rows,
      'POST /passports/log/': () => json({ logged: 2 }, 201),
    });
    render(<MemoryRouter><MyPassportsPage /></MemoryRouter>);
    const list = await screen.findByRole('list');
    // An animal without a log isn't marked as missing one.
    expect(within(list).queryByText(/No feedings/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add to log' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Tick at least one animal first.');

    fireEvent.click(screen.getByRole('button', { name: 'Select all shown' }));
    fireEvent.change(screen.getByLabelText('Food'), { target: { value: 'Fuzzy mouse' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add to log' }));
    expect(await screen.findByText('Logged for 2 animals.')).toBeInTheDocument();
    const [, options] = fetchMock.mock.calls.find(([url, init]) => init?.method === 'POST' && url.includes('/log/'));
    expect(JSON.parse(options.body)).toMatchObject({ codes: ['AAAA2222', 'BBBB3333'], kind: 'fed', food: 'Fuzzy mouse' });
  });
});
