import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import SpeciesFilter from './SpeciesFilter';
import { speciesOptions } from './speciesOptions';

const t = i18n.t.bind(i18n);
const names = (list) => list.map((species) => species.name);

function catalog(count) {
  return Array.from({ length: count }, (_, index) => ({ id: index + 1, name: `Species ${String(index).padStart(2, '0')}`, aliases: [], listing_count: 0 }));
}

const SPECIES = [
  { id: 1, name: 'Leopard Geckos', aliases: ['豹紋守宮'], listing_count: 12 },
  { id: 2, name: 'Ball Pythons', aliases: ['Royal Python'], listing_count: 30 },
  { id: 3, name: 'Corn Snakes', aliases: [], listing_count: 0 },
];

function Harness({ onChange = () => {} }) {
  const [selected, setSelected] = useState([]);
  return <SpeciesFilter selectedValues={selected} onChange={(values) => { onChange(values); setSelected(values); }} />;
}

describe('speciesOptions', () => {
  it('puts the most-listed species first', () => {
    expect(names(speciesOptions(t, SPECIES, '', [], false))).toEqual(['Ball Pythons', 'Leopard Geckos', 'Corn Snakes']);
  });

  it('finds species by any of their names, Chinese included', () => {
    expect(names(speciesOptions(t, SPECIES, '豹紋', [], false))).toEqual(['Leopard Geckos']);
    expect(names(speciesOptions(t, SPECIES, 'royal', [], false))).toEqual(['Ball Pythons']);
    expect(names(speciesOptions(t, SPECIES, 'corn-snake', [], false))).toEqual(['Corn Snakes']);
  });

  it('shortens a long list but keeps chosen species in it', () => {
    const list = catalog(20);
    expect(speciesOptions(t, list, '', [], false)).toHaveLength(8);
    expect(names(speciesOptions(t, list, '', ['Species 15'], false))).toContain('Species 15');
    expect(speciesOptions(t, list, '', [], true)).toHaveLength(20);
  });
});

describe('SpeciesFilter', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ results: SPECIES, next: null, count: 3 }))));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lists species with how many are for sale, and toggles several', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    const ball = await screen.findByRole('button', { name: 'Ball Pythons (30)' });
    fireEvent.click(ball);
    fireEvent.click(screen.getByRole('button', { name: 'Leopard Geckos (12)' }));
    expect(onChange).toHaveBeenLastCalledWith(['Ball Pythons', 'Leopard Geckos']);
    expect(ball).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(ball);
    expect(onChange).toHaveBeenLastCalledWith(['Leopard Geckos']);
  });

  it('narrows the list as you type', async () => {
    render(<Harness />);
    await screen.findByRole('button', { name: 'Ball Pythons (30)' });

    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a species' }), { target: { value: '豹紋守宮' } });

    expect(screen.getByRole('button', { name: 'Leopard Geckos (12)' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ball Pythons (30)' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a species' }), { target: { value: 'zzz' } });
    expect(screen.getByText('No species by that name.')).toBeInTheDocument();
  });

  it('says so when the species list cannot load', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    render(<Harness />);

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load the species list");
  });
});
