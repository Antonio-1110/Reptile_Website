import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import { setGeneNames } from '../../hooks/useGeneNames';
import Header from './Header';

vi.mock('../../api/authApi', async (importOriginal) => ({ ...(await importOriginal()), isLoggedIn: () => false }));

const renderAt = (path) => render(<Header onSearch={() => {}} />, {
  wrapper: ({ children }) => <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>,
});

describe('Header search button', () => {
  it('says Search on the marketplace, where it filters the results in place', () => {
    renderAt('/marketplace?category=equipment');
    expect(screen.getByRole('button', { name: 'Search' })).toHaveAttribute('type', 'submit');
  });

  it('says where it goes on every other page', () => {
    for (const path of ['/', '/auctions', '/posts/3']) {
      const { unmount } = renderAt(path);
      expect(screen.getByRole('button', { name: 'Marketplace' })).toHaveAttribute('type', 'submit');
      expect(screen.queryByRole('button', { name: 'Search' })).not.toBeInTheDocument();
      unmount();
    }
  });
});

describe('Header search tags', () => {
  const SPECIES = [
    { id: 1, name: 'Leopard Geckos', aliases: [], listing_count: 12 },
    { id: 2, name: 'Ball Pythons', aliases: [], listing_count: 30 },
  ];
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (url) => (String(url).includes('/posts/species/')
      ? new Response(JSON.stringify({ results: SPECIES, next: null, count: 2 }))
      : Promise.reject(new TypeError('Failed to fetch')))));
  });
  afterEach(() => vi.unstubAllGlobals());

  const renderSearch = (onSearch) => render(<Header onSearch={onSearch} />, {
    wrapper: ({ children }) => <MemoryRouter initialEntries={['/marketplace']}>{children}</MemoryRouter>,
  });
  const box = () => screen.getByRole('combobox');

  it('suggests popular species on focus and searches with the picked tags', async () => {
    const onSearch = vi.fn();
    renderSearch(onSearch);
    fireEvent.focus(box());
    const options = await screen.findAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['Ball PythonsSpecies', 'Leopard GeckosSpecies']);

    fireEvent.click(options[0]);
    // A morph, found by typing and picked with the keyboard.
    fireEvent.change(box(), { target: { value: 'pied' } });
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    fireEvent.keyDown(box(), { key: 'Enter' });
    fireEvent.click(screen.getByRole('option', { name: /Leopard Geckos/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    expect(onSearch).toHaveBeenLastCalledWith('', [
      { type: 'species', value: 'Ball Pythons' },
      { type: 'morph', value: 'Pied' },
      { type: 'species', value: 'Leopard Geckos' },
    ]);
  });

  it('removes tags with their button or Backspace', async () => {
    const onSearch = vi.fn();
    renderSearch(onSearch);
    fireEvent.focus(box());
    fireEvent.click(await screen.findByRole('option', { name: /Ball Pythons/ }));
    fireEvent.click(screen.getByRole('option', { name: /Leopard Geckos/ }));

    fireEvent.click(screen.getByRole('button', { name: 'Remove Ball Pythons' }));
    fireEvent.keyDown(box(), { key: 'Backspace' });
    fireEvent.change(box(), { target: { value: 'clown' } });
    fireEvent.submit(box().closest('form'));
    expect(onSearch).toHaveBeenLastCalledWith('clown', []);
  });
});

describe('Header morph tags in Chinese', () => {
  afterEach(async () => {
    vi.unstubAllGlobals();
    setGeneNames(null);
    await i18n.changeLanguage('en');
  });

  it('shows a morph by the Chinese name keepers use, keeping the English name as its value', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => (String(url).includes('/genetics/genes/')
      ? new Response(JSON.stringify([{ id: 1, species: 2, name: 'Pastel', name_zh: '粉彩', super_form: 'Super Pastel', super_form_zh: '超級粉彩', aliases: [] }]))
      : Promise.reject(new TypeError('Failed to fetch')))));
    setGeneNames(null);
    await i18n.changeLanguage('zh');
    render(<Header onSearch={() => {}} selectedSearchTags={[{ type: 'morph', value: 'Pastel' }]} />, {
      wrapper: ({ children }) => <MemoryRouter initialEntries={['/marketplace']}>{children}</MemoryRouter>,
    });
    expect(await screen.findByText('粉彩')).toBeInTheDocument();
  });
});
