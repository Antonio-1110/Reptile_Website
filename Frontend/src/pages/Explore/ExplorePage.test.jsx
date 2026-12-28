import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import ExplorePage from './ExplorePage';

describe('ExplorePage', () => {
  it('lists every section with a line on each', () => {
    render(<MemoryRouter><ExplorePage /></MemoryRouter>);
    for (const heading of ['Marketplace', 'Learn', 'Near you']) expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Lost and found.*escaped or found reptile/ })).toHaveAttribute('href', '/lost-found');
    expect(screen.getByRole('link', { name: /Which reptile suits me/ })).toHaveAttribute('href', '/which-reptile');
  });
});
