import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  acceptOffer, confirmPaymentReceived, getAuction, getBiddingStatus, getLatestAuctionForListing, getMyOrderForAuction,
  markHandedOver, payDeposit, placeBid, reportNonPayment,
} from './auctionsApi';

const json = (body) => new Response(JSON.stringify(body), { status: 200 });

function mockFetch(body) {
  const fetchMock = vi.fn(async () => json(body));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const apiAuction = {
  id: 9, status: 'active', seller: { display_name: 'Apex Exotics' }, is_seller: false,
  listing: { id: 4, category: 'live_animal', title: 'Pied Ball Python', image: null, location: 'TPE', genes: null },
  currency: 'TWD', starting_price: '5000.00', min_increment: '100.00', deposit_amount: '500.00',
  starts_at: '2026-09-25T00:00:00Z', ends_at: '2026-09-30T00:00:00Z', bid_count: 2, current_price: '5200.00',
  minimum_next_bid: '5300.00', buy_now_price: null, buy_now_available: false, sold_via: null,
  my_deposit: { id: 1, amount: '500.00', currency: 'TWD', status: 'held', provider_reference: 'secret-ref' },
  my_purchase: null,
};

describe('auctionsApi', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('maps an auction to UI names, dates and safe defaults', async () => {
    mockFetch(apiAuction);
    const auction = await getAuction(9);
    expect(auction).toMatchObject({
      id: 9, sellerName: 'Apex Exotics', isSeller: false, minimumNextBid: '5300.00', buyNowAvailable: false,
      pendingBuyNowCount: 0, saleFellThrough: false, extendWindowMinutes: 0,
      listing: { id: 4, image: '', genes: [] },
      myDeposit: { id: 1, amount: '500.00', currency: 'TWD', status: 'held' },
    });
    expect(auction.endsAt).toEqual(new Date('2026-09-30T00:00:00Z'));
    // Only the fields the UI needs are kept from the deposit.
    expect(auction.myDeposit).not.toHaveProperty('provider_reference');
  });

  it("skips cancelled auctions when finding a listing's latest one", async () => {
    const fetchMock = mockFetch({ results: [{ ...apiAuction, id: 11, status: 'cancelled' }, apiAuction] });
    const auction = await getLatestAuctionForListing(5, 'equipment');
    expect(auction.id).toBe(9);
    expect(new URL(fetchMock.mock.calls[0][0]).searchParams.get('equipment_post')).toBe('5');
  });

  it('returns null when a listing has no auction', async () => {
    mockFetch({ results: [{ ...apiAuction, status: 'cancelled' }] });
    expect(await getLatestAuctionForListing(5)).toBeNull();
  });

  it('sends bids as strings and passes on what the payment gateway needs', async () => {
    const fetchMock = mockFetch({ id: 1, amount: '5300.00', created_at: '2026-09-26T00:00:00Z', is_mine: true, auction: { ...apiAuction, is_leading: false } });
    const { bid, auction } = await placeBid(9, 5300);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ amount: '5300' });
    expect(bid.isMine).toBe(true);
    expect(auction.isLeading).toBe(false);

    const withMax = mockFetch({ id: 4, amount: '5400.00', created_at: '2026-09-26T00:00:00Z', is_mine: true });
    await placeBid(9, 5400, 8000);
    expect(JSON.parse(withMax.mock.calls[0][1].body)).toEqual({ amount: '5400', max_amount: '8000' });

    mockFetch({ id: 2, amount: '500.00', currency: 'TWD', status: 'pending', payment: { checkout_url: 'https://pay.example/x' } });
    const { deposit, payment } = await payDeposit(9);
    expect(deposit.status).toBe('pending');
    expect(payment).toEqual({ checkout_url: 'https://pay.example/x' });
  });

  it('posts order actions to the order endpoints', async () => {
    const fetchMock = mockFetch({ id: 3, role: 'seller', status: 'handed_over' });
    await markHandedOver(3, 'Black Cat 1234');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/v1\/auctions\/orders\/3\/handed-over\/$/);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ note: 'Black Cat 1234' });
  });

  it('reads the payment mode, treating auctions from before it existed as deposit auctions', async () => {
    mockFetch(apiAuction);
    expect((await getAuction(9)).paymentMode).toBe('platform');
    mockFetch({ ...apiAuction, payment_mode: 'direct', deposit_amount: '0.00' });
    expect((await getAuction(9)).paymentMode).toBe('direct');
  });

  it("maps the bidding status and an order's direct-auction fields", async () => {
    mockFetch({
      line_linked: true, phone_verified: false, strikes: 1, strike_limit: 2, blocked: false, completed_payments: 0,
      payments_required: 3, new_bidder: true, max_bid: '3000', max_active_auctions: 2, active_auctions: 1,
      payment_hours: 48, currency: 'TWD',
    });
    expect(await getBiddingStatus()).toMatchObject({
      lineLinked: true, phoneVerified: false, strikes: 1, strikeLimit: 2, newBidder: true, maxBid: '3000',
      maxActiveAuctions: 2, paymentHours: 48,
    });
    mockFetch({ results: [{ id: 3, role: 'seller', status: 'awaiting_payment', payment_mode: 'direct', buyer_strikes: 1 }] });
    expect(await getMyOrderForAuction(9)).toMatchObject({ paymentMode: 'direct', buyerStrikes: 1 });
  });

  it('posts the direct-auction order actions', async () => {
    const fetchMock = mockFetch({ id: 3, role: 'seller', status: 'completed' });
    await confirmPaymentReceived(3);
    await reportNonPayment(3);
    await acceptOffer(3);
    const urls = fetchMock.mock.calls.map(([url]) => url);
    expect(urls[0]).toMatch(/\/auctions\/orders\/3\/payment-received\/$/);
    expect(urls[1]).toMatch(/\/auctions\/orders\/3\/report-non-payment\/$/);
    expect(urls[2]).toMatch(/\/auctions\/orders\/3\/accept\/$/);
  });
});
