import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import '../../i18n';
import SavedReplyCopy from './SavedReplyCopy';

describe('SavedReplyCopy', () => {
  it('copies the chosen reply with the listing and buyer filled in', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    render(
      <SavedReplyCopy
        replies={[{ id: 1, title: 'Hi', body: 'Hi' }, { id: 2, title: 'Available', body: 'Hi {buyer}, {listing} is still available.' }]}
        listingTitle="Pied ball python" buyerName="amy"
      />,
      { wrapper: MemoryRouter },
    );
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await screen.findByText(/^Copied/)).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith('Hi amy, Pied ball python is still available.');
    vi.unstubAllGlobals();
  });

  it('links to seller tools when there are no saved replies yet', () => {
    render(<SavedReplyCopy replies={[]} />, { wrapper: MemoryRouter });
    expect(screen.getByRole('link')).toHaveAttribute('href', '/seller-tools');
  });
});
