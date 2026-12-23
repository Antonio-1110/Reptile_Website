import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import OfferCard from './OfferCard';
import MakeOfferPanel from '../ListingDetail/components/MakeOfferPanel';
import ListingQuestions from '../ListingDetail/components/ListingQuestions';
import { answerOffer, askQuestion, getQuestions, makeOffer } from '../../api/dealsApi';

vi.mock('../../api/dealsApi', () => ({
  answerOffer: vi.fn(),
  makeOffer: vi.fn(() => Promise.resolve({ id: 1 })),
  getQuestions: vi.fn(),
  askQuestion: vi.fn(),
  answerQuestion: vi.fn(),
  hideQuestion: vi.fn(),
  deleteQuestion: vi.fn(),
}));
vi.mock('../../api/listingsApi', async (importOriginal) => ({ ...(await importOriginal()), isLoggedIn: () => true }));

const inRouter = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);

const offer = {
  id: 4, kind: 'price', status: 'pending', amount: '2500.00', swap_description: '', last_by: 'buyer', turn: 'seller',
  my_side: 'seller', expires_at: '2026-12-25T10:00:00Z', deal_id: null,
  history: [{ by: 'buyer', amount: '2500.00', message: 'Can you do 2500?', at: '2026-12-23T10:00:00Z' }],
  listing: { title: 'Tangerine gecko', path: '/posts/7', thumbnail: '', price: '3000.00' },
  buyer: { id: 2, username: 'mei', rating: null, reviews: 0, no_shows: 1, completed_deals: 0 },
  seller: { id: 1, username: 'apex' },
};

describe('OfferCard', () => {
  afterEach(() => vi.clearAllMocks());

  it("lets the seller answer on their turn and shows the buyer's record", async () => {
    answerOffer.mockResolvedValue({ ...offer, status: 'accepted', turn: null, deal_id: 9 });
    const onChange = vi.fn();
    inRouter(<OfferCard offer={offer} onChange={onChange} />);
    expect(screen.getByText('1 no-show', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Can you do 2500?')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Withdraw' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(answerOffer).toHaveBeenCalledWith(4, 'accept', {});
  });

  it("only lets the buyer withdraw while it's the seller's turn", () => {
    inRouter(<OfferCard offer={{ ...offer, my_side: 'buyer' }} onChange={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeInTheDocument();
  });
});

describe('MakeOfferPanel', () => {
  afterEach(() => vi.clearAllMocks());

  it('proposes a swap when the seller takes trades', async () => {
    const listing = { id: 7, clutch: [], openToTrades: true, tradeWants: 'Adult females' };
    inRouter(<MakeOfferPanel listing={listing} category="live_animal" onToast={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Propose a swap' }));
    expect(screen.getByText('The seller would take: Adult females')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/What you'd swap/), { target: { value: 'A Tremper female' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send offer' }));
    await waitFor(() => expect(screen.getByText('Offer sent.')).toBeInTheDocument());
    expect(makeOffer).toHaveBeenCalledWith(expect.objectContaining({ kind: 'swap', swapDescription: 'A Tremper female', listingId: 7 }));
  });

  it('shows no swap button when the seller takes no trades', () => {
    inRouter(<MakeOfferPanel listing={{ id: 7, clutch: [], openToTrades: false }} category="live_animal" onToast={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Propose a swap' })).not.toBeInTheDocument();
  });
});

describe('ListingQuestions', () => {
  afterEach(() => vi.clearAllMocks());

  it('shows answers and lets a buyer ask', async () => {
    getQuestions.mockResolvedValue([
      { id: 1, asker: 'mei', question: 'Eating well?', answer: 'Yes, crickets.', created_at: '2026-12-20T00:00:00Z', is_hidden: false },
    ]);
    askQuestion.mockResolvedValue({ id: 2, asker: 'me', question: 'Sexed?', answer: '', created_at: '2026-12-23T00:00:00Z', is_mine: true, is_hidden: false });
    inRouter(<ListingQuestions listing={{ id: 7, isOwn: false }} category="live_animal" />);
    expect(await screen.findByText('Yes, crickets.', { exact: false })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Ask the seller a question'), { target: { value: 'Sexed?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByText('Sexed?', { exact: false })).toBeInTheDocument();
    expect(screen.getByText(/Only you can see this/)).toBeInTheDocument();
  });

  it('gives the seller an answer box and no ask form', async () => {
    getQuestions.mockResolvedValue([
      { id: 1, asker: 'mei', question: 'Eating well?', answer: '', created_at: '2026-12-20T00:00:00Z', is_hidden: false },
    ]);
    inRouter(<ListingQuestions listing={{ id: 7, isOwn: true }} category="live_animal" />);
    expect(await screen.findByRole('button', { name: 'Answer' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Ask the seller a question')).not.toBeInTheDocument();
  });
});
