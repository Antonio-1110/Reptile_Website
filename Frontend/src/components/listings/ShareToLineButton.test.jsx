import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ShareToLineButton from './ShareToLineButton';

describe('ShareToLineButton', () => {
  it('opens LINE in a new tab with a post linking back to the listing', () => {
    render(<ShareToLineButton listing={{ id: 7, category: 'live_animal', title: 'Pastel ball python', price: 3200, location: 'tainan' }} />);

    const link = screen.getByRole('link', { name: /Share to LINE/ });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    const text = new URL(link.href).searchParams.get('text');
    expect(link.href.startsWith('https://line.me/R/share?text=')).toBe(true);
    expect(text).toContain('Pastel ball python');
    expect(text).toContain('NT$3,200');
    expect(text).toContain(`${window.location.origin}/s/posts/7`);
  });
});
