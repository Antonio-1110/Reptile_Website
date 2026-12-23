import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ExpoLabelsPage from './ExpoLabelsPage';

const seller = { id: 3, username: 'gecko_mei', display_name: 'Mei' };
const animal = (id, overrides = {}) => ({
  id, title: `Gecko ${id}`, price: '4300.00', sex: '1.0', genes: ['Mack Snow', 'Tremper'], status: 'available',
  is_hidden: false, species_review: null, created_at: `2026-12-0${id}T00:00:00Z`, seller, ...overrides,
});

function renderWith(liveAnimals, equipment = []) {
  vi.stubGlobal('fetch', vi.fn(async (url) => new Response(JSON.stringify({
    count: 0, next: null, results: String(url).includes('/equipment/') ? equipment : liveAnimals,
  }), { status: 200 })));
  render(<ExpoLabelsPage />, { wrapper: ({ children }) => <MemoryRouter>{children}</MemoryRouter> });
}

const labels = () => document.querySelectorAll('.expo-labels-preview .expo-label:not(.expo-label--blank)');
const labelFor = (title) => [...labels()].find((label) => within(label).queryByText(title));

describe('ExpoLabelsPage', () => {
  beforeEach(() => localStorage.setItem('accessToken', 'token'));
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('makes a label with keeper notation, genes, price and a QR code for each listing for sale', async () => {
    renderWith([animal(1), animal(2, { sex: 'unsexed', genes: [] })]);
    expect(await screen.findByText('2 labels on 1 sheet')).toBeInTheDocument();
    const first = labelFor('Gecko 1');
    const second = labelFor('Gecko 2');
        expect(within(first).getByText('Mack Snow / Tremper')).toBeInTheDocument();
    expect(within(first).getByText('1.0')).toBeInTheDocument();
    expect(within(first).getByText('NT$4,300')).toBeInTheDocument();
    expect(within(first).getByRole('img', { name: 'QR code linking to "Gecko 1"' })).toBeInTheDocument();
    expect(within(second).getByText('0.0.1')).toBeInTheDocument();
  });

  it('leaves out sold, hidden and unreviewed listings, and starts with reserved ones unticked', async () => {
    renderWith([
      animal(1),
      animal(2, { status: 'sold' }),
      animal(3, { is_hidden: true }),
      animal(4, { species_review: { status: 'pending', name: 'Odd gecko' } }),
      animal(5, { status: 'reserved' }),
    ]);
    expect(await screen.findByText('1 label on 1 sheet')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Gecko 1' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Gecko 5/ })).not.toBeChecked();
    expect(screen.queryByText('Gecko 2')).not.toBeInTheDocument();
    expect(screen.queryByText('Gecko 3')).not.toBeInTheDocument();
    expect(screen.queryByText('Gecko 4')).not.toBeInTheDocument();
  });

  it('can hide prices, skip used stickers and print', async () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    renderWith([animal(1)], [{ id: 9, title: 'Heat mat', price: '500.00', status: 'available', created_at: '2026-11-01T00:00:00Z', seller }]);
    await screen.findByText('2 labels on 1 sheet');
    expect(within(labelFor('Heat mat')).queryByText('1.0')).not.toBeInTheDocument(); // equipment has no sex

    fireEvent.click(screen.getByRole('checkbox', { name: 'Show prices' }));
    expect(screen.queryByText('NT$4,300')).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('spinbutton', { name: 'Skip stickers already used' }), { target: { value: '4' } });
    expect(document.querySelectorAll('.expo-labels-preview .expo-label--blank')).toHaveLength(4);

    fireEvent.click(screen.getByRole('button', { name: 'Print labels' }));
    expect(print).toHaveBeenCalled();
    // What prints is a copy straight under <body>, kept in step with the preview.
    expect(document.querySelectorAll('body > .expo-print-root .expo-label--blank')).toHaveLength(4);
  });

  it('turns off printing when nothing is picked', async () => {
    renderWith([animal(1)]);
    await screen.findByText('1 label on 1 sheet');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByText('Pick at least one listing to print.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Print labels' })).toBeDisabled();
    expect(labels()).toHaveLength(0);
  });

  it('points sellers with nothing for sale to the listing form', async () => {
    renderWith([animal(1, { status: 'sold' })]);
    expect(await screen.findByText('Nothing to label yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Post a listing' })).toHaveAttribute('href', '/postinput');
  });
});
