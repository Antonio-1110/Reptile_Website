import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
    expect(names(speciesOptions(t, SPECIES, '', []))).toEqual(['Ball Pythons', 'Leopard Geckos', 'Corn Snakes']);
  });

  it('finds species by any of their names, Chinese included', () => {
    expect(names(speciesOptions(t, SPECIES, '豹紋', []))).toEqual(['Leopard Geckos']);
    expect(names(speciesOptions(t, SPECIES, 'royal', []))).toEqual(['Ball Pythons']);
    expect(names(speciesOptions(t, SPECIES, 'corn-snake', []))).toEqual(['Corn Snakes']);
  });

  it('leaves out species that are already chosen', () => {
    expect(names(speciesOptions(t, SPECIES, '', ['Ball Pythons']))).toEqual(['Leopard Geckos', 'Corn Snakes']);
    expect(speciesOptions(t, catalog(20), '', [])).toHaveLength(20);
  });
});

describe('SpeciesFilter', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ results: SPECIES, next: null, count: 3 }))));
  });
  afterEach(() => vi.unstubAllGlobals());

  const box = () => screen.getByRole('combobox', { name: 'Find a species' });

  async function openSuggestions() {
    await waitFor(() => expect(screen.queryByText('Loading species…')).not.toBeInTheDocument());
    fireEvent.focus(box());
  }

  it('suggests species when the box is focused and adds picked ones as tags', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await openSuggestions();

    fireEvent.click(screen.getByRole('option', { name: 'Ball Pythons (30)' }));
    fireEvent.click(screen.getByRole('option', { name: 'Leopard Geckos (12)' }));
    expect(onChange).toHaveBeenLastCalledWith(['Ball Pythons', 'Leopard Geckos']);
    // A chosen species becomes a tag and leaves the suggestions.
    expect(screen.queryByRole('option', { name: 'Ball Pythons (30)' })).not.toBeInTheDocument();
    expect(box()).toHaveAttribute('placeholder', 'Add another species');

    fireEvent.click(screen.getByRole('button', { name: 'Remove Ball Pythons' }));
    expect(onChange).toHaveBeenLastCalledWith(['Leopard Geckos']);
  });

  it('narrows the suggestions as you type and picks with the keyboard', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await openSuggestions();

    fireEvent.change(box(), { target: { value: '豹紋守宮' } });
    expect(screen.getByRole('option', { name: 'Leopard Geckos (12)' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Ball Pythons (30)' })).not.toBeInTheDocument();
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith(['Leopard Geckos']);
    expect(box()).toHaveValue('');

    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith(['Leopard Geckos', 'Ball Pythons']);

    // Backspace in an empty box takes off the last tag.
    fireEvent.keyDown(box(), { key: 'Backspace' });
    expect(onChange).toHaveBeenLastCalledWith(['Leopard Geckos']);

    fireEvent.change(box(), { target: { value: 'zzz' } });
    expect(screen.getByText('No species by that name.')).toBeInTheDocument();
  });

  it('says so when the species list cannot load', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    render(<Harness />);

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load the species list");
  });
});
