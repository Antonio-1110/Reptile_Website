import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import AccountMenu from './AccountMenu';
import { setFeatures } from '../../hooks/useFeature';

vi.mock('../../api/authApi', async (importOriginal) => ({ ...(await importOriginal()), getMe: vi.fn(() => Promise.resolve({ is_staff: false })) }));

const NONE = { inquiries: 0, alerts: 0, deals: 0 };
const openMenu = () => fireEvent.click(screen.getByRole('button', { name: /My account/ }));
const hrefsIn = (heading) => within(screen.getByRole('region', { name: heading })).getAllByRole('link').map((link) => link.getAttribute('href'));

describe('AccountMenu', () => {
  it('groups the account pages by buying, selling and keeping, behind one button', () => {
    render(<AccountMenu onSignOut={() => {}} counts={NONE} />, { wrapper: MemoryRouter });
    expect(screen.queryByRole('link', { name: 'My listings' })).not.toBeInTheDocument();
    openMenu();
    expect(screen.getByRole('button', { name: /My account/ })).toHaveAttribute('aria-expanded', 'true');
    expect(hrefsIn('Buying')).toEqual(['/saved', '/saved-searches', '/following', '/offers', '/repeat-orders', '/orders']);
    expect(hrefsIn('Selling')).toEqual(['/my-listings', '/inquiries', '/my-shop', '/seller-tools']);
    expect(hrefsIn('Animals and account')).toEqual(['/passports', '/alerts', '/settings']);
  });

  it('leaves out My orders while auctions are switched off', () => {
    setFeatures({ auctions: false });
    render(<AccountMenu onSignOut={() => {}} counts={NONE} />, { wrapper: MemoryRouter });
    openMenu();
    expect(screen.queryByRole('link', { name: 'My orders' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My listings' })).toBeInTheDocument();
  });

  it('signs out from the menu', () => {
    const onSignOut = vi.fn();
    render(<AccountMenu onSignOut={onSignOut} counts={NONE} />, { wrapper: MemoryRouter });
    openMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalled();
  });

  it('closes on Escape and after picking a page', () => {
    render(<AccountMenu onSignOut={() => {}} counts={NONE} />, { wrapper: MemoryRouter });
    openMenu();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('link', { name: 'My orders' })).not.toBeInTheDocument();
    openMenu();
    fireEvent.click(screen.getByRole('link', { name: 'My orders' }));
    expect(screen.queryByRole('link', { name: 'My orders' })).not.toBeInTheDocument();
  });

  it('counts inquiries and offers waiting on the user, and leaves alerts to the bell', () => {
    render(<AccountMenu onSignOut={() => {}} counts={{ inquiries: 2, alerts: 5, deals: 1 }} />, { wrapper: MemoryRouter });
    const toggle = screen.getByRole('button', { name: /My account.*2 inquiries waiting for your reply/ });
    expect(toggle).toHaveTextContent('3');
    openMenu();
    expect(screen.getByRole('link', { name: /Inquiries.*2 inquiries waiting/ })).toHaveAttribute('href', '/inquiries');
    expect(screen.getByRole('link', { name: /Alerts.*5 unread alerts/ })).toHaveAttribute('href', '/alerts');
  });

  it('shows no badge when nothing is waiting', () => {
    render(<AccountMenu onSignOut={() => {}} counts={{ ...NONE, alerts: 4 }} />, { wrapper: MemoryRouter });
    expect(screen.getByRole('button', { name: /My account/ }).textContent).not.toMatch(/\d/);
  });
});
