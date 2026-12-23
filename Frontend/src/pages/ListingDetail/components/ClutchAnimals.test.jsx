import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ClutchAnimals from './ClutchAnimals';
import { updateClutchAnimalStatus } from '../../../api/listingsApi';

vi.mock('../../../api/listingsApi', async (importOriginal) => ({
  ...(await importOriginal()),
  updateClutchAnimalStatus: vi.fn(),
}));

const animals = [
  { id: 1, label: 'A', sex: '1.0', genetics: 'Pied', genes: ['Pied'], price: '4500.00', status: 'available' },
  { id: 2, label: '', sex: '0.1', genetics: '', genes: [], price: null, status: 'sold' },
];
const listing = { id: 9, clutch: animals, isOwn: false };

const renderInRouter = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('ClutchAnimals', () => {
  afterEach(() => vi.clearAllMocks());

  it('lists each animal with its own sex, morph, price and status for buyers', () => {
    renderInRouter(<ClutchAnimals listing={listing} onListingChange={() => {}} />);
    expect(screen.getByRole('rowheader', { name: 'A' })).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'Animal 2' })).toBeInTheDocument();
    expect(screen.getByText('Pied')).toBeInTheDocument();
    expect(screen.getByText('NT$4,500')).toBeInTheDocument();
    expect(screen.getByText('Ask')).toBeInTheDocument();
    expect(screen.getByText('Sold')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it("links an animal to its passport when it has one", () => {
    const withPassport = { ...listing, clutch: [{ ...animals[0], passport: 'ABC123' }, animals[1]] };
    renderInRouter(<ClutchAnimals listing={withPassport} onListingChange={() => {}} />);
    expect(screen.getByRole('link', { name: 'Passport for A' })).toHaveAttribute('href', '/passports/ABC123');
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('lets the seller change one animal and shows the listing the server sends back', async () => {
    const updated = { ...listing, isOwn: true, clutch: [{ ...animals[0], status: 'reserved' }, animals[1]] };
    updateClutchAnimalStatus.mockResolvedValue(updated);
    const onListingChange = vi.fn();
    renderInRouter(<ClutchAnimals listing={{ ...listing, isOwn: true }} onListingChange={onListingChange} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Status of A' }), { target: { value: 'reserved' } });
    await waitFor(() => expect(onListingChange).toHaveBeenCalledWith(updated));
    expect(updateClutchAnimalStatus).toHaveBeenCalledWith(9, animals, 1, 'reserved');
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
  });

  it('says so when the change could not be saved', async () => {
    updateClutchAnimalStatus.mockRejectedValue(new Error('Network down'));
    renderInRouter(<ClutchAnimals listing={{ ...listing, isOwn: true }} onListingChange={() => {}} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Status of A' }), { target: { value: 'sold' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Network down');
  });
});
