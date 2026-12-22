import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  createListing: vi.fn(),
  deleteListing: vi.fn(),
  saveListingPhotos: vi.fn(),
  getSpecies: vi.fn(),
  getCurrentProfile: vi.fn(),
}));
vi.mock('../../api/listingsApi', () => ({
  ...api,
  listingPagePath: (id) => `/posts/${id}`,
}));

import QuickListingPage from './QuickListingPage';

const SPECIES = [
  { id: 1, name: 'Leopard Geckos', aliases: ['豹紋守宮'] },
  { id: 2, name: 'Ball Pythons', aliases: [] },
];

function photo(name = 'gecko.jpg') {
  return new File(['x'.repeat(100)], name, { type: 'image/jpeg' });
}

async function renderPage() {
  render(<MemoryRouter><QuickListingPage /></MemoryRouter>);
  await screen.findByRole('button', { name: 'Leopard Geckos' });
}

function addPhotos(...files) {
  fireEvent.change(screen.getByLabelText(/Take or choose photos|Add more/), { target: { files } });
}

describe('QuickListingPage', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset());
    api.getSpecies.mockResolvedValue(SPECIES);
    api.getCurrentProfile.mockResolvedValue({ remaining_post_count: 3, max_post_count: 5, max_images_per_post: 3 });
    api.createListing.mockResolvedValue({ id: 42, title: 'Leopard Geckos · Female', species_review: null });
    api.saveListingPhotos.mockResolvedValue({});
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    URL.revokeObjectURL = vi.fn();
    window.scrollTo = vi.fn();
  });

  it('keeps the details locked until a photo is added', async () => {
    await renderPage();

    expect(screen.getByText('Add at least one photo to continue.')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Species' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Post listing' })).toBeDisabled();
  });

  it('posts a listing from photos and a few taps, with a title made from the choices', async () => {
    await renderPage();
    addPhotos(photo('a.jpg'), photo('b.jpg'));
    await screen.findByAltText('Photo 2');

    fireEvent.click(screen.getByRole('button', { name: 'Leopard Geckos' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Female' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Price (NT$)' }), { target: { value: '1800' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Location' }), { target: { value: 'taipei' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Post listing' }));

    expect(await screen.findByText('Your listing is live')).toBeInTheDocument();
    const form = api.createListing.mock.calls[0][0];
    expect(form).toMatchObject({
      category: 'live_animal', speciesId: 1, species: 'Leopard Geckos', sex: 'female', price: '1800',
      location: 'taipei', title: 'Leopard Geckos · Female', description: '', shippingMethods: ['localPickup'],
    });
    expect(api.saveListingPhotos).toHaveBeenCalledWith(
      42, 'live_animal', [expect.objectContaining({ file: expect.any(File) }), expect.anything()], { confirmNotDuplicate: false },
    );
    expect(screen.getByRole('link', { name: 'Add more details' })).toHaveAttribute('href', '/postinput?edit=42&category=live_animal');
    const share = new URL(screen.getByRole('link', { name: /Share to LINE/ }).href).searchParams.get('text');
    expect(share).toContain('NT$1,800 · Taipei City');
    expect(share).toContain('/s/posts/42');
  });

  it('remembers the place and delivery for the next listing', async () => {
    await renderPage();
    addPhotos(photo());
    await screen.findByAltText('Photo 1');
    fireEvent.click(screen.getByRole('button', { name: 'Leopard Geckos' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Price (NT$)' }), { target: { value: '900' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Location' }), { target: { value: 'tainan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Shipping' }));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Post listing' }));
    fireEvent.click(await screen.findByRole('button', { name: 'List another animal' }));

    expect(screen.getByRole('combobox', { name: 'Location' })).toHaveValue('tainan');
    expect(screen.getByRole('button', { name: 'Shipping' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('lets the seller pick which photo is the cover', async () => {
    await renderPage();
    addPhotos(photo('a.jpg'), photo('b.jpg'));
    fireEvent.click(await screen.findByRole('button', { name: 'Make cover' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leopard Geckos' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Price (NT$)' }), { target: { value: '900' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Location' }), { target: { value: 'taipei' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Post listing' }));

    await screen.findByText('Your listing is live');
    const [items] = api.saveListingPhotos.mock.calls[0].slice(2);
    expect(items.map((item) => item.file.name)).toEqual(['b.jpg', 'a.jpg']);
  });

  it('shows the server error and keeps the form', async () => {
    api.createListing.mockRejectedValue(Object.assign(new Error('bad'), { fields: { price: 'Ensure this value is less than or equal to 1000000.' } }));
    await renderPage();
    addPhotos(photo());
    await screen.findByAltText('Photo 1');
    fireEvent.click(screen.getByRole('button', { name: 'Leopard Geckos' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Price (NT$)' }), { target: { value: '5' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Location' }), { target: { value: 'taipei' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Post listing' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('less than or equal');
    expect(api.saveListingPhotos).not.toHaveBeenCalled();
  });

  it('refuses photos beyond the plan limit', async () => {
    await renderPage();
    addPhotos(photo('1.jpg'), photo('2.jpg'), photo('3.jpg'), photo('4.jpg'));

    expect(await screen.findByRole('alert')).toHaveTextContent('3');
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(3));
  });

  function fillAndPost() {
    fireEvent.click(screen.getByRole('button', { name: 'Leopard Geckos' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Price (NT$)' }), { target: { value: '1800' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Location' }), { target: { value: 'taipei' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Post listing' }));
  }

  const duplicateError = (message) => Object.assign(new Error(message), {
    fields: {}, duplicateOf: { id: 7, category: 'live_animal', title: 'Leopard Geckos · Female' },
  });

  it('points to the existing listing when the server calls it a repost, and can post anyway', async () => {
    api.createListing
      .mockRejectedValueOnce(duplicateError('You already have this listing.'))
      .mockResolvedValueOnce({ id: 43, title: 'Leopard Geckos', species_review: null });
    await renderPage();
    addPhotos(photo());
    await screen.findByAltText('Photo 1');
    fillAndPost();

    expect(await screen.findByText("Looks like you've already listed this")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open "Leopard Geckos · Female"' })).toHaveAttribute('href', '/posts/7');
    expect(api.saveListingPhotos).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: "It's a different animal, post anyway" }));

    expect(await screen.findByText('Your listing is live')).toBeInTheDocument();
    expect(api.createListing.mock.calls[1][0].confirmNotDuplicate).toBe(true);
    expect(api.saveListingPhotos.mock.calls[0][3]).toEqual({ confirmNotDuplicate: true });
  });

  it('reuses the saved listing when only its photos were a repost, or discards it', async () => {
    api.saveListingPhotos.mockRejectedValueOnce(duplicateError('These photos are already on your listing.'));
    await renderPage();
    addPhotos(photo());
    await screen.findByAltText('Photo 1');
    fillAndPost();

    await screen.findByText('These photos are already on your listing.');
    fireEvent.click(screen.getByRole('button', { name: 'Discard this new listing' }));

    await waitFor(() => expect(api.deleteListing).toHaveBeenCalledWith(42, 'live_animal'));
    expect(screen.queryByText("Looks like you've already listed this")).not.toBeInTheDocument();
  });

  it('does not create the listing twice when confirming a photo repost', async () => {
    api.saveListingPhotos.mockRejectedValueOnce(duplicateError('These photos are already on your listing.'));
    await renderPage();
    addPhotos(photo());
    await screen.findByAltText('Photo 1');
    fillAndPost();
    fireEvent.click(await screen.findByRole('button', { name: "It's a different animal, post anyway" }));

    expect(await screen.findByText('Your listing is live')).toBeInTheDocument();
    expect(api.createListing).toHaveBeenCalledTimes(1);
    expect(api.saveListingPhotos).toHaveBeenLastCalledWith(42, 'live_animal', expect.any(Array), { confirmNotDuplicate: true });
  });
});
