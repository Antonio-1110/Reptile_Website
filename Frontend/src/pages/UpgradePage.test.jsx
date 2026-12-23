import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import UpgradePage from './UpgradePage';
import { setFeatures } from '../hooks/useFeature';

const json = (body) => new Response(JSON.stringify(body), { status: 200 });
const plan = (id, overrides = {}) => ({
  id, max_post_count: 5, max_images_per_post: 3, can_start_auction: false, auction_fee_rate: null,
  monthly_price: null, currency: 'TWD', ...overrides,
});

function renderWithPlans(feeRate, profile = {}, application = { status: 404, body: { detail: 'none' } }, submitted = null, path = '/upgrade') {
  vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
    if (String(url).includes('/account/plans/')) {
      return json([
        plan('hobbyist'),
        plan('commercial_paid', { can_start_auction: true, auction_fee_rate: feeRate, monthly_price: '499.00' }),
      ]);
    }
    if (String(url).includes('/account/seller-application/')) {
      if (options.method === 'POST') {
        const reply = submitted || { status: 201, body: { plan: 'pro', status: 'pending', created_at: '2026-12-19T08:00:00Z' } };
        return new Response(JSON.stringify(reply.body), { status: reply.status });
      }
      return new Response(JSON.stringify(application.body), { status: application.status });
    }
    return json({ username: 'gecko_mei', account_type: 'hobbyist', is_paid_account: false, launch_offer_ends_at: null, ...profile });
  }));
  render(<UpgradePage />, { wrapper: ({ children }) => <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter> });
}

describe('UpgradePage', () => {
  beforeEach(() => localStorage.setItem('accessToken', 'token'));
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('advertises free auction sales while the fee is 0, only on plans that run auctions', async () => {
    renderWithPlans('0');
    expect(await screen.findByText('0% fee on auction sales for now')).toBeInTheDocument();
    expect(screen.getAllByText(/fee on auction sales/)).toHaveLength(1);
  });

  it('shows the fee as a percentage once there is one', async () => {
    renderWithPlans('0.05');
    expect(await screen.findByText('5% fee on auction sales')).toBeInTheDocument();
  });

  it('shows paid plans as free for now, since staff grant them by email', async () => {
    renderWithPlans('0.03');
    expect(await screen.findByText('Free for now')).toBeInTheDocument();
    expect(screen.getByText('Free')).toBeInTheDocument();
    expect(screen.queryByText(/NT\$|a month/)).not.toBeInTheDocument();
  });

  it('tells early sellers when their launch offer ends', async () => {
    renderWithPlans('0.03', { launch_offer_ends_at: '2027-03-29T08:00:00Z' });
    expect(await screen.findByText(/Early seller offer: auctions you start before March 29, 2027 have no fee/)).toBeInTheDocument();
  });

  it('says nothing about a launch offer to sellers without one', async () => {
    renderWithPlans('0.03');
    await screen.findByText('Free for now');
    expect(screen.queryByText(/Early seller offer/)).not.toBeInTheDocument();
  });

  it('applies for a plan in the site and then shows the application as waiting', async () => {
    renderWithPlans('0.03');
    fireEvent.click(await screen.findByRole('button', { name: 'Choose this plan' }));
    expect(screen.getByRole('heading', { name: 'Apply for Commercial Pro' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Shop or breeder name/), { target: { value: 'Gecko Garden' } });
    fireEvent.change(screen.getByLabelText(/What do you keep/), { target: { value: 'Leopard geckos' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send application' }));
    expect(await screen.findByText('Application sent')).toBeInTheDocument();
    const post = fetch.mock.calls.find(([, options]) => options?.method === 'POST');
    expect(JSON.parse(post[1].body)).toMatchObject({ plan: 'pro', shop_name: 'Gecko Garden', animals: 'Leopard geckos' });
    expect(screen.queryByRole('button', { name: 'Choose this plan' })).not.toBeInTheDocument();
  });

  it('opens the application straight away from an apply link', async () => {
    renderWithPlans('0.03', {}, undefined, null, '/upgrade?apply=commercial_paid');
    expect(await screen.findByRole('heading', { name: 'Apply for Commercial Pro' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('heading', { name: /Apply for/ })).not.toBeInTheDocument();
  });

  it('ignores an apply link for a plan the seller already has', async () => {
    renderWithPlans('0.03', { account_type: 'commercial', is_paid_account: true }, undefined, null, '/upgrade?apply=commercial');
    await screen.findByText('Current plan');
    expect(screen.queryByRole('heading', { name: /Apply for/ })).not.toBeInTheDocument();
  });

  it('shows a waiting application instead of the plan buttons', async () => {
    renderWithPlans('0.03', {}, { status: 200, body: { plan: 'pro', status: 'pending', created_at: '2026-12-19T08:00:00Z' } });
    expect(await screen.findByText(/You asked for Commercial Pro on December 19, 2026/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Choose this plan' })).not.toBeInTheDocument();
  });

  it('shows why the last application was declined and lets the seller apply again', async () => {
    renderWithPlans('0.03', {}, { status: 200, body: { plan: 'pro', status: 'declined', decline_reason: 'Add a link', created_at: '2026-12-19T08:00:00Z' } });
    expect(await screen.findByText('Reason: Add a link')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose this plan' })).toBeInTheDocument();
  });

  it('shows the server error when an application is refused', async () => {
    renderWithPlans('0.03', {}, undefined, { status: 400, body: { detail: 'You already have an application waiting for review.' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Choose this plan' }));
    fireEvent.change(screen.getByLabelText(/Shop or breeder name/), { target: { value: 'Gecko Garden' } });
    fireEvent.change(screen.getByLabelText(/What do you keep/), { target: { value: 'Geckos' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send application' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You already have an application waiting for review.');
  });

  it('says nothing about auctions while they are switched off', async () => {
    setFeatures({ auctions: false });
    renderWithPlans('0', { launch_offer_ends_at: '2027-03-29T08:00:00Z' });
    await screen.findByText('Free for now');
    expect(screen.getByText('Commercial accounts can list more animals and show more photos.')).toBeInTheDocument();
    expect(screen.queryByText(/auction/i)).not.toBeInTheDocument();
  });
});
