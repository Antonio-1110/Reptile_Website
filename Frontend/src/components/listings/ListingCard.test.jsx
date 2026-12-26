import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import ListingCard from './ListingCard';

const animal = {
  id: 12, title: 'Pastel Pied Ball Python', image: 'https://example.com/p.jpg', sex: '0.1', genes: ['Pastel', 'Pied'],
  location: 'taipei', price: '9000.00', seller: 'Apex Exotics', sellerTag: 'apex_exotics',
};

describe('ListingCard', () => {
  it('shows what a buyer scans for and links to the listing', () => {
    render(<ListingCard animal={animal} />, { wrapper: MemoryRouter });
    expect(screen.getByRole('img', { name: animal.title })).toHaveAttribute('src', animal.image);
    expect(screen.getByText('Pastel')).toBeInTheDocument();
    expect(screen.getByText('Pied')).toBeInTheDocument();
    expect(screen.getByText('NT$9,000')).toBeInTheDocument();
    // The sex in plain words, without keepers' shorthand (0.1), which confused buyers.
    expect(screen.getByText('Female')).toBeInTheDocument();
    expect(screen.queryByText('0.1')).not.toBeInTheDocument();
    expect(screen.getByText(/Taipei City/)).toBeInTheDocument();
    expect(screen.getAllByRole('link').some((link) => link.getAttribute('href') === '/posts/12')).toBe(true);
    expect(screen.getByRole('link', { name: 'Seller: apex_exotics' })).toBeInTheDocument();
  });

  it('shows the small copy of the cover photo when the listing has one', () => {
    render(<ListingCard animal={{ ...animal, thumbnail: 'https://example.com/p.thumb.webp' }} />, { wrapper: MemoryRouter });
    expect(screen.getByRole('img', { name: animal.title })).toHaveAttribute('src', 'https://example.com/p.thumb.webp');
  });

  it('shows a clutch as a starting price and how many animals are left', () => {
    const clutch = { ...animal, price: '2500.00', clutchSummary: { count: 5, available: 3, reserved: 1, sold: 1 } };
    render(<ListingCard animal={clutch} />, { wrapper: MemoryRouter });
    expect(screen.getByText('From NT$2,500')).toBeInTheDocument();
    expect(screen.getByText('3 of 5 available')).toBeInTheDocument();
    expect(screen.queryByText('Female')).not.toBeInTheDocument();
  });
});
