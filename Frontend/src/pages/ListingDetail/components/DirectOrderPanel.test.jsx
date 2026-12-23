import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import OrderPanel from './OrderPanel';
import { acceptOffer, confirmPaymentReceived, payOrder, reportNonPayment } from '../../../api/auctionsApi';

vi.mock('../../../api/auctionsApi', () => ({
  acceptOffer: vi.fn(async () => ({})),
  confirmPaymentReceived: vi.fn(async () => ({})),
  confirmReceived: vi.fn(async () => ({})),
  decideRunnerUp: vi.fn(async () => ({})),
  declineOffer: vi.fn(async () => ({})),
  markHandedOver: vi.fn(async () => ({})),
  payOrder: vi.fn(async () => ({})),
  reportNonPayment: vi.fn(async () => ({})),
  reportProblem: vi.fn(async () => ({})),
}));

const future = new Date(Date.now() + 24 * 3600 * 1000);
const past = new Date(Date.now() - 3600 * 1000);

// An order from a direct auction: the buyer pays the seller, who confirms it here.
const order = (fields = {}) => ({
  id: 3, role: 'buyer', paymentMode: 'direct', status: 'awaiting_payment', balanceStatus: 'none', currency: 'TWD',
  price: '1200.00', balance: '1200.00', depositAmount: null, buyerStrikes: null,
  paymentDueAt: future, counterpart: { username: 'seller', line: 'seller-line' }, ...fields,
});

function renderPanel(fields, category) {
  const handlers = { onChanged: vi.fn(), onToast: vi.fn() };
  render(<OrderPanel order={order(fields)} category={category} {...handlers} />);
  return handlers;
}

describe('OrderPanel for a direct auction', () => {
  it('tells the winner to pay the seller directly, with no pay button', () => {
    renderPanel();
    expect(screen.getByText(/Contact the seller below and pay them directly/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Pay/ })).not.toBeInTheDocument();
    expect(payOrder).not.toHaveBeenCalled();
  });

  it('lets the seller confirm the payment arrived, after asking', async () => {
    const { onToast } = renderPanel({ role: 'seller' });
    fireEvent.click(screen.getByRole('button', { name: 'Payment received' }));
    fireEvent.click(screen.getByRole('button', { name: "Yes, I've been paid" }));
    await waitFor(() => expect(confirmPaymentReceived).toHaveBeenCalledWith(3));
    expect(onToast).toHaveBeenCalledWith('Sale completed. Thank you!');
  });

  it('only offers to report non-payment once the deadline has passed', async () => {
    renderPanel({ role: 'seller' });
    expect(screen.queryByRole('button', { name: 'Report non-payment' })).not.toBeInTheDocument();
    expect(screen.getByText(/you can report it here/)).toBeInTheDocument();
  });

  it('reports non-payment after the deadline', async () => {
    const { onToast } = renderPanel({ role: 'seller', paymentDueAt: past });
    fireEvent.click(screen.getByRole('button', { name: 'Report non-payment' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, report it' }));
    await waitFor(() => expect(reportNonPayment).toHaveBeenCalledWith(3));
    expect(onToast).toHaveBeenCalledWith('Reported. You can now offer it to the runner-up.');
  });

  it("warns the seller about a buyer's earlier unpaid wins", () => {
    renderPanel({ role: 'seller', buyerStrikes: 1 });
    expect(screen.getByText('This buyer has 1 unpaid auction win on record, reported by a seller.')).toBeInTheDocument();
  });

  it('lets the runner-up accept with one tap', async () => {
    const { onToast } = renderPanel({ status: 'offered', counterpart: null });
    fireEvent.click(screen.getByRole('button', { name: 'Accept for NT$1,200' }));
    await waitFor(() => expect(acceptOffer).toHaveBeenCalledWith(3));
    expect(onToast).toHaveBeenCalledWith('Offer accepted. Contact the seller to pay.');
    expect(payOrder).not.toHaveBeenCalled();
  });

  it('falls back to the usual wording where a direct auction needs none of its own', () => {
    renderPanel({ status: 'declined' });
    expect(screen.getByText("You didn't take up this offer.")).toBeInTheDocument();
  });
});

describe('OrderPanel contact note for a direct auction', () => {
  it("doesn't tell the buyer to pay through the site", () => {
    renderPanel();
    expect(screen.getByText(/You pay them directly/)).toBeInTheDocument();
    expect(screen.queryByText(/do not pay the seller directly/i)).not.toBeInTheDocument();
  });
});
