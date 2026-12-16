import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import BidPanel from './BidPanel';
import { getBiddingStatus, payDeposit, placeBid } from '../../../api/auctionsApi';

vi.mock('../../../api/auctionsApi', () => ({
  cancelAuction: vi.fn(),
  getBiddingStatus: vi.fn(),
  payDeposit: vi.fn(),
  placeBid: vi.fn(),
}));
vi.mock('../../../utils/lineLogin', () => ({
  lineLoginEnabled: () => true,
  buildLineLoginUrl: () => 'https://access.line.me/oauth2/v2.1/authorize',
}));

// A direct auction: no deposit, the winner pays the seller.
const auction = (fields = {}) => ({
  id: 7, currency: 'TWD', minimumNextBid: '1000.00', minIncrement: '100.00', depositAmount: '0.00',
  paymentMode: 'direct', bidCount: 0, isSeller: false, myDeposit: null, extendWindowMinutes: 0, ...fields,
});

const status = (fields = {}) => ({
  lineLinked: true, phoneVerified: true, strikes: 0, strikeLimit: 2, blocked: false, completedPayments: 0,
  paymentsRequired: 3, newBidder: true, maxBid: '3000', maxActiveAuctions: 2, activeAuctions: 0,
  paymentHours: 48, currency: 'TWD', ...fields,
});

function renderPanel(props = {}) {
  const handlers = { onChanged: vi.fn(), showToast: vi.fn() };
  render(
    <BidPanel auction={auction()} phase="live" topBid={null} hasOwnBid={false} {...handlers} {...props} />,
    { wrapper: MemoryRouter },
  );
  return handlers;
}

describe('BidPanel in a direct auction', () => {
  beforeEach(() => {
    localStorage.setItem('accessToken', 'token');
    vi.clearAllMocks();
  });

  it('never asks for a deposit', async () => {
    getBiddingStatus.mockResolvedValue(status());
    renderPanel();
    expect(await screen.findByRole('button', { name: 'Place bid' })).toBeInTheDocument();
    expect(screen.queryByText(/deposit/i)).not.toBeInTheDocument();
    expect(payDeposit).not.toHaveBeenCalled();
  });

  it('lists what is missing before the bidder can bid, with a way to do each', async () => {
    getBiddingStatus.mockResolvedValue(status({ lineLinked: false, phoneVerified: false }));
    renderPanel();
    expect(await screen.findByRole('heading', { name: 'Before you bid' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Link LINE/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Verify phone' })).toHaveAttribute('href', '/settings#phone');
    expect(screen.queryByRole('button', { name: 'Place bid' })).not.toBeInTheDocument();
  });

  it('ticks off what is already done', async () => {
    getBiddingStatus.mockResolvedValue(status({ phoneVerified: false }));
    renderPanel();
    await screen.findByRole('heading', { name: 'Before you bid' });
    expect(screen.queryByRole('button', { name: /Link LINE/ })).not.toBeInTheDocument();
    expect(screen.getByText('(Done)')).toBeInTheDocument();
  });

  it('tells a blocked bidder why, and how to dispute it', async () => {
    getBiddingStatus.mockResolvedValue(status({ strikes: 2, blocked: true }));
    renderPanel();
    expect(await screen.findByRole('alert')).toHaveTextContent(/reported 2 auctions you won and didn't pay for/);
    expect(screen.queryByRole('button', { name: 'Place bid' })).not.toBeInTheDocument();
  });

  it('keeps new bidders under their maximum bid, and explains the limits', async () => {
    getBiddingStatus.mockResolvedValue(status({ strikes: 1 }));
    renderPanel();
    const input = await screen.findByLabelText(/Your bid/);
    fireEvent.change(input, { target: { value: '3500' } });
    expect(screen.getByText('As a new bidder you can bid up to NT$3,000.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Place bid' })).toBeDisabled();
    expect(screen.getByText(/pay the seller directly within 48 hours/)).toBeInTheDocument();
    expect(screen.getByText(/New bidder limits until you've completed 3 purchases \(0 so far\)/)).toBeInTheDocument();
    expect(screen.getByText(/You have 1 unpaid win reported/)).toBeInTheDocument();
  });

  it('places a bid once the bidder qualifies', async () => {
    getBiddingStatus.mockResolvedValue(status({ newBidder: false, maxBid: null, maxActiveAuctions: null }));
    placeBid.mockResolvedValue({ id: 1 });
    const { showToast } = renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Place bid' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm bid' }));
    await waitFor(() => expect(placeBid).toHaveBeenCalledWith(7, '1000'));
    expect(showToast).toHaveBeenCalled();
  });

  it('offers a retry when the check fails', async () => {
    getBiddingStatus.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(status());
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Place bid' })).toBeInTheDocument();
  });

  it("doesn't check sellers or visitors", () => {
    renderPanel({ auction: auction({ isSeller: true }) });
    expect(getBiddingStatus).not.toHaveBeenCalled();
  });

  it('shows no deposit wording once the auction is over', () => {
    renderPanel({ phase: 'ended', hasOwnBid: true, auction: auction({ bidCount: 3, soldPrice: '1500.00' }) });
    expect(screen.getByText("This auction has ended and you didn't win.")).toBeInTheDocument();
  });
});
