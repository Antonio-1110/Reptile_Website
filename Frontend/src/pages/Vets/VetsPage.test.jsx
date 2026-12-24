import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '../../i18n';
import VetsPage from './VetsPage';
import { mapUrl, telHref } from './vetLinks';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

const clinic = (overrides) => ({
  id: 1, name_zh: '牧光特殊寵物專科醫院', name_en: 'Lumos Exotic Animal Clinic', city: 'TPE',
  address: '臺北市大同區民族西路65號1樓', phone: '02-2592-6590', website: 'https://lumosvet.weebly.com/',
  note_zh: '陸龜、守宮、蛇', note_en: 'Tortoises, geckos, snakes', source_url: 'https://lumosvet.weebly.com/contact.html',
  checked_on: '2026-12-23', ...overrides,
});

const renderPage = () => render(<MemoryRouter><VetsPage /></MemoryRouter>);

describe('VetsPage', () => {
  afterEach(async () => {
    vi.unstubAllGlobals();
    await i18n.changeLanguage('en');
  });

  it('lists clinics by city with call, map and source links, and filters by area', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json([
      clinic({ id: 2, name_zh: '峽灣動物醫院', name_en: '', city: 'TNN', address: '', phone: '06-251-7213', note_en: '' }),
      clinic(),
    ])));
    renderPage();

    const cards = await screen.findAllByRole('listitem');
    // Taipei comes before Tainan in the site's city order, whatever order the API used.
    expect(within(cards[0]).getByRole('heading')).toHaveTextContent('Lumos Exotic Animal Clinic');
    expect(within(cards[0]).getByText('牧光特殊寵物專科醫院')).toBeInTheDocument();
    expect(within(cards[0]).getByRole('link', { name: 'Call 02-2592-6590' })).toHaveAttribute('href', 'tel:0225926590');
    expect(within(cards[0]).getByRole('link', { name: 'source' })).toHaveAttribute('href', 'https://lumosvet.weebly.com/contact.html');
    // A clinic with no English name or note shows the Chinese ones.
    expect(within(cards[1]).getByRole('heading')).toHaveTextContent('峽灣動物醫院');
    expect(within(cards[1]).getByText('陸龜、守宮、蛇')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Area'), { target: { value: 'TNN' } });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('峽灣動物醫院');
  });

  it('shows Chinese names and notes in Chinese', async () => {
    await i18n.changeLanguage('zh');
    vi.stubGlobal('fetch', vi.fn(async () => json([clinic()])));
    renderPage();
    expect(await screen.findByRole('heading', { level: 3 })).toHaveTextContent('牧光特殊寵物專科醫院');
    expect(screen.getByText('陸龜、守宮、蛇')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '撥打 02-2592-6590' })).toBeInTheDocument();
  });

  it('offers a retry when the list fails to load', async () => {
    const fetchMock = vi.fn(async () => json({ detail: 'down' }, 500));
    vi.stubGlobal('fetch', fetchMock);
    renderPage();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fetchMock.mockImplementation(async () => json([clinic()]));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 3 })).toHaveTextContent('Lumos Exotic Animal Clinic');
  });
});

describe('map and phone links', () => {
  it('searches the map by name and address', () => {
    expect(mapUrl({ name_zh: '甲醫院', address: '臺北市' })).toBe(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('甲醫院 臺北市')}`,
    );
    expect(mapUrl({ name_zh: '甲醫院', address: '' })).toContain(encodeURIComponent('甲醫院'));
  });

  it('dials digits only', () => {
    expect(telHref('(02) 2653-3636')).toBe('tel:0226533636');
  });
});
