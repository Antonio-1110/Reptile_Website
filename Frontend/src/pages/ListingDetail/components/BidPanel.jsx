import './BidPanel.css';
import { useCallback, useEffect, useState } from 'react';
import useListingTranslation from '../useListingTranslation';
import { isLoggedIn } from '../../../api/authApi';
import { cancelAuction, getBiddingStatus, payDeposit, placeBid, relistAuction } from '../../../api/auctionsApi';
import WatchAuctionButton from './WatchAuctionButton';
import { SUPPORT_EMAIL } from '../../../constants/site';
import { formatMoney } from '../../../utils/auctionFormat';
import { startCheckout } from '../../../utils/checkout';
import { lineLoginEnabled } from '../../../utils/lineLogin';
import LineSignInButton from '../../SignIn/LineSignInButton';
import { Link } from 'react-router';

// Quick-pick buttons: the minimum bid and a few increments above it.
const QUICK_PICK_STEPS = [0, 1, 3];

// Deposits in these states no longer let the viewer bid, so they can start a new one.
const PAYABLE_DEPOSIT_STATES = [undefined, 'failed', 'cancelled'];

// Everything the viewer can do on an auction: sign in, pay the deposit (or, in a direct auction, meet
// the bidding requirements), bid, or (as the seller) cancel. Calls onChanged() after anything that
// changes the auction so the page reloads it.
export default function BidPanel({ auction, phase, topBid, hasOwnBid, onChanged, showToast, category }) {
  const { t, i18n } = useListingTranslation(category);
  const money = (amount) => formatMoney(amount, auction.currency, i18n.resolvedLanguage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [confirming, setConfirming] = useState(false);
  // Optional maximum: the site bids for the viewer, one increment at a time, up to this.
  const [useMax, setUseMax] = useState(false);
  const [maxDraft, setMaxDraft] = useState('');

  // Direct auctions (no deposit): whether this account may bid, and its new-bidder limits. The API
  // enforces all of it; this is the checklist that explains what's missing.
  const direct = auction.paymentMode === 'direct';
  const needsStatus = direct && isLoggedIn() && !auction.isSeller && (phase === 'live' || phase === 'upcoming');
  const [bidding, setBidding] = useState({ status: null, error: false });
  const loadBiddingStatus = useCallback(() => {
    setBidding({ status: null, error: false });
    getBiddingStatus()
      .then((status) => setBidding({ status, error: false }))
      .catch(() => setBidding({ status: null, error: true }));
  }, []);
  useEffect(() => {
    if (needsStatus) loadBiddingStatus();
  }, [needsStatus, loadBiddingStatus]);
  const biddingStatus = bidding.status;
  const maxBid = biddingStatus?.maxBid ? Number(biddingStatus.maxBid) : null;

  const minimum = Number(auction.minimumNextBid);
  const increment = Number(auction.minIncrement);
  // Until the user types, the field follows the minimum as other people bid.
  const amountText = draft === '' ? String(minimum) : draft;
  const amount = Number(amountText);
  const amountError = !amountText || Number.isNaN(amount)
    ? t('auctions.bid.enterAmount')
    : amount < minimum ? t('auctions.bid.tooLow', { amount: money(minimum) })
      : maxBid !== null && amount > maxBid ? t('directAuctions.overMaxBid', { amount: money(maxBid) }) : '';
  const maxAmount = Number(maxDraft);
  const maxError = !useMax ? ''
    : !maxDraft || Number.isNaN(maxAmount) ? t('auctionExtras.maxBid.enter')
      : maxAmount < amount ? t('auctionExtras.maxBid.belowBid')
        : maxBid !== null && maxAmount > maxBid ? t('directAuctions.overMaxBid', { amount: money(maxBid) }) : '';
  const formError = amountError || maxError;

  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (requestError) {
      setError(requestError.message);
      // Someone may have outbid us or the auction may have closed: show the latest state, and let the
      // amount follow the new minimum rather than keep a figure that's now too low.
      setDraft('');
      onChanged();
      if (needsStatus) loadBiddingStatus();
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  const handleDeposit = () => run(async () => {
    const result = await payDeposit(auction.id);
    if (startCheckout(result.payment)) return;
    showToast(t(result.deposit.status === 'held' ? 'auctions.deposit.paidToast' : 'auctions.deposit.pendingToast'));
    onChanged();
  });

  const handleBid = () => run(async () => {
    const result = useMax ? await placeBid(auction.id, amountText, maxDraft) : await placeBid(auction.id, amountText);
    setDraft('');
    setMaxDraft('');
    setUseMax(false);
    // Someone else's maximum may have answered straight away; say so rather than "bid placed".
    if (result?.auction && !result.auction.isLeading) showToast(t('auctionExtras.outbidAtOnce'), 'error');
    else if (useMax) showToast(t('auctionExtras.maxBid.placedToast', { amount: money(amountText), max: money(maxDraft) }));
    else showToast(t('auctions.bid.placedToast', { amount: money(amountText) }));
    onChanged();
  });

  const handleRelist = () => run(async () => {
    await relistAuction(auction.id);
    showToast(t('auctionExtras.relist.done'));
    onChanged();
  });

  const handleCancel = () => run(async () => {
    await cancelAuction(auction.id);
    showToast(t('auctions.seller.cancelledToast'));
    onChanged();
  });

  const errorLine = error && <p className="bid-panel-error" role="alert">{error}</p>;
  const depositStatus = auction.myDeposit?.status;
  const isTopBidder = Boolean(topBid?.isMine);

  // The seller can run an auction that ended unsold again, with the same prices and length.
  const unsold = phase === 'cancelled' || (phase === 'ended' && (!auction.soldVia || auction.saleFellThrough));
  const relistButton = auction.isSeller && unsold && (
    <button type="button" className="bid-panel-secondary" disabled={busy} onClick={handleRelist}>{t('auctionExtras.relist.button')}</button>
  );

  if (phase === 'cancelled') {
    return (
      <Panel tone="muted">
        <p>{t(direct ? 'directAuctions.result.cancelled' : 'auctions.result.cancelled')}</p>
        {relistButton}
        {errorLine}
      </Panel>
    );
  }

  if (phase === 'ended') {
    const { key, won } = endedMessage(auction, isTopBidder, hasOwnBid);
    const directKey = direct && key === 'auctions.result.lost' ? 'directAuctions.result.lost' : key;
    return (
      <Panel tone={won ? 'success' : 'muted'}>
        <p>{t(directKey, { price: money(auction.soldPrice) })}</p>
        {relistButton}
        {errorLine}
      </Panel>
    );
  }

  if (!isLoggedIn()) {
    const next = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
    return (
      <Panel>
        <p>{t(direct ? 'directAuctions.signInToBid' : 'auctions.signInToBid')}</p>
        <Link className="bid-panel-primary" to={`/signin?next=${next}`}>{t('navigation.signIn')}</Link>
      </Panel>
    );
  }

  if (auction.isSeller) {
    const canCancel = auction.bidCount === 0;
    return (
      <Panel>
        <p>{t('auctions.seller.yourAuction')}</p>
        {auction.reservePrice && (
          <p className="bid-panel-hint">
            {t(auction.reserveMet ? 'auctionExtras.reserve.sellerMet' : 'auctionExtras.reserve.sellerNotMet', { amount: money(auction.reservePrice) })}
          </p>
        )}
        {auction.watcherCount !== null && <p className="bid-panel-hint">{t('auctionExtras.watchers', { count: auction.watcherCount })}</p>}
        {canCancel ? (
          confirming ? (
            <div className="bid-panel-row">
              <button type="button" className="bid-panel-danger" disabled={busy} onClick={handleCancel}>
                {t('auctions.seller.confirmCancel')}
              </button>
              <button type="button" className="bid-panel-secondary" disabled={busy} onClick={() => setConfirming(false)}>
                {t('auctions.keep')}
              </button>
            </div>
          ) : (
            <button type="button" className="bid-panel-secondary" onClick={() => setConfirming(true)}>
              {t('auctions.seller.cancel')}
            </button>
          )
        ) : (
          <p className="bid-panel-hint">{t('auctions.seller.cantCancel')}</p>
        )}
        {errorLine}
      </Panel>
    );
  }

  if (direct && !biddingStatus) {
    return (
      <Panel>
        {bidding.error ? (
          <>
            <p role="alert" className="bid-panel-error">{t('directAuctions.checklist.loadError')}</p>
            <button type="button" className="bid-panel-secondary" onClick={loadBiddingStatus}>
              {t('directAuctions.checklist.retry')}
            </button>
          </>
        ) : (
          <p role="status">{t('directAuctions.checklist.loading')}</p>
        )}
      </Panel>
    );
  }

  if (direct && biddingStatus.blocked) {
    return (
      <Panel tone="muted">
        <p role="alert">{t('directAuctions.blocked', { count: biddingStatus.strikes, email: SUPPORT_EMAIL })}</p>
      </Panel>
    );
  }

  if (direct && (!biddingStatus.lineLinked || !biddingStatus.phoneVerified)) {
    return <BidderChecklist status={biddingStatus} t={t} />;
  }

  if (!direct && PAYABLE_DEPOSIT_STATES.includes(depositStatus)) {
    return (
      <Panel>
        <h2 className="bid-panel-heading">{t('auctions.deposit.heading')}</h2>
        <p>{t('auctions.deposit.explain', { amount: money(auction.depositAmount) })}</p>
        {depositStatus === 'failed' && <p className="bid-panel-hint">{t('auctions.deposit.failed')}</p>}
        <button type="button" className="bid-panel-primary" disabled={busy} onClick={handleDeposit}>
          {busy ? t('auctions.pleaseWait') : t('auctions.deposit.pay', { amount: money(auction.depositAmount) })}
        </button>
        {errorLine}
      </Panel>
    );
  }

  if (!direct && depositStatus === 'pending') {
    return (
      <Panel>
        <h2 className="bid-panel-heading">{t('auctions.deposit.pendingHeading')}</h2>
        <p>{t('auctions.deposit.pending', { amount: money(auction.depositAmount) })}</p>
        <button type="button" className="bid-panel-primary" disabled={busy} onClick={handleDeposit}>
          {busy ? t('auctions.pleaseWait') : t('auctions.deposit.continuePayment')}
        </button>
        {errorLine}
      </Panel>
    );
  }

  // Deposit held (or released/captured, which only happens once the auction is over), or a direct
  // auction's requirements met.
  if (phase === 'upcoming') {
    return (
      <Panel>
        <p>{t(direct ? 'auctions.detail.noBidsYetUpcoming' : 'auctions.bid.notOpenYet', { amount: money(minimum) })}</p>
        <WatchAuctionButton auction={auction} onChanged={onChanged} />
      </Panel>
    );
  }

  return (
    <Panel tone={isTopBidder ? 'success' : undefined}>
      {isTopBidder && <p className="bid-panel-status bid-panel-status--leading">{t('auctions.bid.leading')}</p>}
      {!isTopBidder && hasOwnBid && <p className="bid-panel-status bid-panel-status--outbid">{t('auctions.bid.outbid')}</p>}
      {auction.myMaxBid && isTopBidder && <p className="bid-panel-hint">{t('auctionExtras.maxBid.yours', { amount: money(auction.myMaxBid) })}</p>}
      {auction.hasReserve && (
        <p className={`bid-panel-hint${auction.reserveMet ? '' : ' bid-panel-hint--warning'}`}>
          {t(auction.reserveMet ? 'auctionExtras.reserve.met' : 'auctionExtras.reserve.notMet')}
        </p>
      )}

      <form
        className="bid-panel-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!formError) setConfirming(true);
        }}
      >
        <label className="bid-panel-label" htmlFor="bid-amount">
          {t('auctions.bid.yourBid')} <span>{t('auctions.bid.minimum', { amount: money(minimum) })}</span>
        </label>
        <div className="bid-panel-row">
          <input
            id="bid-amount"
            className="bid-panel-input"
            type="number"
            inputMode="decimal"
            min={minimum}
            step="any"
            value={amountText}
            aria-invalid={Boolean(amountError)}
            aria-describedby={amountError ? 'bid-amount-error' : undefined}
            onChange={(event) => {
              setDraft(event.target.value);
              setConfirming(false);
            }}
          />
          {!confirming && (
            <button type="submit" className="bid-panel-primary" disabled={busy || Boolean(formError)}>
              {t('auctions.bid.place')}
            </button>
          )}
        </div>
        {amountError && draft !== '' && <p id="bid-amount-error" className="bid-panel-error">{amountError}</p>}

        <label className="bid-panel-max-toggle">
          <input
            type="checkbox"
            checked={useMax}
            onChange={(event) => {
              setUseMax(event.target.checked);
              setConfirming(false);
            }}
          />
          {t('auctionExtras.maxBid.toggle')}
        </label>
        {useMax && (
          <div className="bid-panel-max">
            <label className="bid-panel-label" htmlFor="bid-max">{t('auctionExtras.maxBid.label')}</label>
            <input
              id="bid-max"
              className="bid-panel-input"
              type="number"
              inputMode="decimal"
              min={amount || minimum}
              step="any"
              value={maxDraft}
              aria-invalid={Boolean(maxError)}
              aria-describedby="bid-max-hint"
              onChange={(event) => {
                setMaxDraft(event.target.value);
                setConfirming(false);
              }}
            />
            <p id="bid-max-hint" className={maxError && maxDraft !== '' ? 'bid-panel-error' : 'bid-panel-hint'}>
              {maxError && maxDraft !== '' ? maxError : t('auctionExtras.maxBid.hint')}
            </p>
          </div>
        )}

        <div className="bid-panel-picks">
          {QUICK_PICK_STEPS.map((steps) => {
            const value = minimum + steps * increment;
            return (
              <button
                key={steps}
                type="button"
                className={`bid-panel-pick${amount === value ? ' is-selected' : ''}`}
                onClick={() => {
                  setDraft(String(value));
                  setConfirming(false);
                }}
              >
                {money(value)}
              </button>
            );
          })}
        </div>
      </form>

      {confirming && (
        <div className="bid-panel-confirm">
          <p>
            {useMax
              ? t('auctionExtras.maxBid.confirmPrompt', { amount: money(amountText), max: money(maxDraft) })
              : t('auctions.bid.confirmPrompt', { amount: money(amountText) })}
          </p>
          <div className="bid-panel-row">
            <button type="button" className="bid-panel-primary" disabled={busy} onClick={handleBid}>
              {busy ? t('auctions.pleaseWait') : t('auctions.bid.confirm')}
            </button>
            <button type="button" className="bid-panel-secondary" disabled={busy} onClick={() => setConfirming(false)}>
              {t('auctions.keep')}
            </button>
          </div>
        </div>
      )}
      {errorLine}
      {direct ? (
        <DirectBidHints status={biddingStatus} money={money} t={t} />
      ) : (
        <p className="bid-panel-hint">{t('auctions.deposit.held', { amount: money(auction.depositAmount) })}</p>
      )}
      {auction.extendWindowMinutes > 0 && (
        <p className="bid-panel-hint">
          {t('auctions.bid.extendHint', { window: auction.extendWindowMinutes, by: auction.extendByMinutes })}
        </p>
      )}
      <WatchAuctionButton auction={auction} onChanged={onChanged} />
    </Panel>
  );
}

// What the viewer is told once an auction is over, and whether it's good news for them.
function endedMessage(auction, isTopBidder, hasOwnBid) {
  const purchaseStatus = auction.myPurchase?.status;
  if (auction.soldVia === 'buy_now') {
    if (auction.isSeller) return { key: 'auctions.result.sellerBoughtNow' };
    if (purchaseStatus === 'paid') return { key: 'auctions.result.boughtNow', won: true };
    if (purchaseStatus) return { key: 'auctions.result.buyNowBeaten' };
    if (auction.myDeposit) return { key: 'auctions.result.closedByBuyNow' };
    return { key: 'auctions.result.soldBuyNow' };
  }
  // Bids that never reached the reserve: nobody won.
  const belowReserve = auction.hasReserve && auction.bidCount > 0 && !auction.soldVia;
  if (auction.isSeller) {
    if (belowReserve) return { key: 'auctionExtras.reserve.endedSeller' };
    return { key: auction.bidCount ? 'auctions.result.sellerSold' : 'auctions.result.sellerNoBids' };
  }
  if (belowReserve) return { key: 'auctionExtras.reserve.ended' };
  if (isTopBidder) return { key: 'auctions.result.won', won: true };
  if (hasOwnBid) return { key: 'auctions.result.lost' };
  return { key: 'auctions.result.ended' };
}

// What a direct auction asks of bidders, ticked off for this account, with a way to do each.
function BidderChecklist({ status, t }) {
  const next = `${window.location.pathname}${window.location.search}`;
  const item = (done, label, action) => (
    <li className={`bid-panel-check${done ? ' is-done' : ''}`}>
      <span className="bid-panel-check-mark" aria-hidden="true">{done ? '✓' : '•'}</span>
      <span className="bid-panel-check-label">
        {label}
        {done && <span className="bid-panel-visually-hidden"> ({t('directAuctions.checklist.done')})</span>}
      </span>
      {!done && action}
    </li>
  );
  const lineAction = lineLoginEnabled()
    ? <LineSignInButton link next={next} label={t('directAuctions.checklist.linkLine')} showDivider={false} />
    : <span className="bid-panel-hint">{t('directAuctions.checklist.lineUnavailable')}</span>;
  return (
    <Panel>
      <h2 className="bid-panel-heading">{t('directAuctions.checklist.heading')}</h2>
      <p>{t('directAuctions.checklist.intro')}</p>
      <ul className="bid-panel-checklist">
        {item(status.lineLinked, t('directAuctions.checklist.line'), lineAction)}
        {item(status.phoneVerified, t('directAuctions.checklist.phone'), (
          <Link className="bid-panel-secondary" to="/settings#phone">{t('directAuctions.checklist.verifyPhone')}</Link>
        ))}
      </ul>
    </Panel>
  );
}

// Under the bid form of a direct auction: how paying works, the new-bidder limits, strikes so far.
function DirectBidHints({ status, money, t }) {
  return (
    <>
      <p className="bid-panel-hint">{t('directAuctions.terms', { hours: status.paymentHours, limit: status.strikeLimit })}</p>
      {status.newBidder && (
        <p className="bid-panel-hint">
          {t('directAuctions.newBidder', {
            required: status.paymentsRequired, done: status.completedPayments,
            maxBid: money(status.maxBid), maxAuctions: status.maxActiveAuctions,
          })}
        </p>
      )}
      {status.strikes > 0 && (
        <p className="bid-panel-hint bid-panel-hint--warning">{t('directAuctions.strikeWarning', { count: status.strikes })}</p>
      )}
    </>
  );
}

function Panel({ tone, children }) {
  return <section className={`bid-panel${tone ? ` bid-panel--${tone}` : ''}`}>{children}</section>;
}
