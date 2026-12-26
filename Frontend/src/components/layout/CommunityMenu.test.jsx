import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import CommunityMenu from './CommunityMenu';

describe('CommunityMenu', () => {
  it('opens a list of the community pages and closes on Escape', () => {
    render(<MemoryRouter><CommunityMenu /></MemoryRouter>);
    const button = screen.getByRole('button', { name: /Explore/ });
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(['/wanted', '/hatches', '/rehoming', '/expos', '/vets', '/tools/pairing-calculator', '/which-reptile', '/morphs', '/lost-found', '/boarding', '/feeders']);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });
});
