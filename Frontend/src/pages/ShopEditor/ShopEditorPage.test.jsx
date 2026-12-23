import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ShopEditorPage from './ShopEditorPage';

function respond(body, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function renderEditor(handlers = {}) {
  const fetchMock = vi.fn(async (url, options = {}) => {
    const path = String(url);
    const method = options.method || 'GET';
    const key = `${method} ${path.replace(/^.*\/api\/v1/, '')}`;
    if (handlers[key]) return handlers[key](options);
    if (key === 'GET /account/profile/') return respond({ username: 'gecko_garden', first_name: '', username_change_days: 30 });
    if (key === 'GET /account/shop/') return respond({ story: 'Old story', banner_url: null });
    if (key === 'GET /account/shop/animals/') return respond([]);
    return respond({ detail: `unexpected ${key}` }, 500);
  });
  vi.stubGlobal('fetch', fetchMock);
  localStorage.setItem('access_token', 'token');
  render(<MemoryRouter><ShopEditorPage /></MemoryRouter>);
  return fetchMock;
}

describe('ShopEditorPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows the short link and saves the story', async () => {
    const fetchMock = renderEditor({
      'PATCH /account/shop/': (options) => respond({ story: JSON.parse(options.body).story, banner_url: null }),
    });
    expect(await screen.findByRole('link', { name: 'View my shop page' })).toHaveAttribute('href', '/@gecko_garden');
    expect(screen.getByText(/old link keeps working for 30 days/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Tell buyers who you are'), { target: { value: 'New story' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save story' }));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    const patch = fetchMock.mock.calls.find(([, options]) => options?.method === 'PATCH');
    expect(JSON.parse(patch[1].body)).toEqual({ story: 'New story' });
  });

  it('adds a breeding animal and shows server errors on the form', async () => {
    let attempts = 0;
    renderEditor({
      'POST /account/shop/animals/': () => {
        attempts += 1;
        return attempts === 1
          ? respond({ detail: 'A shop page can show up to 24 breeding animals.' }, 400)
          : respond({ id: 3, name: 'Mango', species: '', morph: 'Tangerine', sex: 'male', note: '', photo_url: null }, 201);
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Add breeding animal' }));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Mango' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('A shop page can show up to 24 breeding animals.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Mango')).toBeInTheDocument();
    expect(screen.getByText('Tangerine · Male')).toBeInTheDocument();
  });
});
