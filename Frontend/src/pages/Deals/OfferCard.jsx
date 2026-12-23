import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { answerOffer } from '../../api/dealsApi';
import { formatDateTime, formatMoney } from '../../utils/auctionFormat';
import BuyerRecord from './BuyerRecord';

// One offer as its buyer or seller sees it: the price on the table, the back-and-forth, and the moves
// open to the viewer (accept, decline or counter on their turn; the buyer can always withdraw).
export default function OfferCard({ offer, onChange }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const [countering, setCountering] = useState(false);
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const money = (value) => formatMoney(value, 'TWD', language);
  const myTurn = offer.status === 'pending' && offer.turn === offer.my_side;
  const iAmSeller = offer.my_side === 'seller';
  const who = (side) => (side === offer.my_side ? t('deals.offers.you') : side === 'buyer' ? offer.buyer.username : offer.seller.username);

  const run = async (action, extra = {}) => {
    setError('');
    setBusy(true);
    try {
      onChange(await answerOffer(offer.id, action, extra));
      setCountering(false);
      setAmount('');
      setMessage('');
    } catch (requestError) {
      setError(requestError.message || t('deals.offers.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={`deals-card${myTurn ? ' needs-action' : ''}`}>
      <div className="deals-card-head">
        {offer.listing.thumbnail && <img src={offer.listing.thumbnail} alt="" className="deals-thumb" />}
        <div>
          <h2>{offer.listing.path ? <Link to={offer.listing.path}>{offer.listing.title}</Link> : offer.listing.title}</h2>
          <p className="deals-muted">
            {iAmSeller ? t('deals.offers.from', { name: offer.buyer.username }) : t('deals.offers.to', { name: offer.seller.username })}
            {offer.listing.price && <> · {t('deals.offers.asking', { price: money(offer.listing.price) })}</>}
          </p>
        </div>
        <span className={`deals-status deals-status--${offer.status}`}>{t(`deals.offers.status.${offer.status}`)}</span>
      </div>

      <div className="deals-offer-amount">
        {offer.kind === 'swap' ? (
          <>
            <strong>{t('deals.offers.swapFor', { what: offer.swap_description })}</strong>
            {Number(offer.amount) > 0 && <span>{t('deals.offers.plusCash', { amount: money(offer.amount) })}</span>}
          </>
        ) : <strong>{money(offer.amount)}</strong>}
      </div>

      {iAmSeller && <BuyerRecord record={offer.buyer} />}

      <ol className="deals-history">
        {offer.history.map((move, index) => (
          <li key={`${move.at}-${index}`}>
            <span className="deals-muted">{formatDateTime(new Date(move.at), language)}</span>{' '}
            {t(`deals.offers.moves.${move.action || (index === 0 ? 'offer' : 'counter')}`, {
              name: who(move.by), amount: move.amount ? money(move.amount) : '',
            })}
            {move.message && <q>{move.message}</q>}
          </li>
        ))}
      </ol>

      {offer.status === 'pending' && (
        <p className="deals-muted">
          {myTurn ? t('deals.offers.yourTurn', { date: formatDateTime(new Date(offer.expires_at), language) })
            : t('deals.offers.theirTurn', { date: formatDateTime(new Date(offer.expires_at), language) })}
        </p>
      )}

      {offer.deal_id && <Link className="deals-button" to={`/deals/${offer.deal_id}`}>{t('deals.offers.openDeal')}</Link>}

      {offer.status === 'pending' && (
        <div className="deals-actions">
          {myTurn && (
            <>
              <button type="button" className="deals-button" disabled={busy} onClick={() => run('accept')}>{t('deals.offers.accept')}</button>
              <button type="button" className="deals-button is-quiet" disabled={busy} onClick={() => setCountering((value) => !value)}>{t('deals.offers.counter')}</button>
              <button type="button" className="deals-button is-quiet" disabled={busy} onClick={() => run('decline')}>{t('deals.offers.decline')}</button>
            </>
          )}
          {offer.my_side === 'buyer' && (
            <button type="button" className="deals-button is-quiet" disabled={busy} onClick={() => run('withdraw')}>{t('deals.offers.withdraw')}</button>
          )}
        </div>
      )}

      {countering && (
        <form className="deals-form" onSubmit={(event) => { event.preventDefault(); run('counter', { amount, message }); }}>
          <label>
            <span>{t('deals.offers.counterAmount')}</span>
            <input type="number" min="0" step="1" inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value)} required={offer.kind === 'price'} />
          </label>
          <label>
            <span>{t('deals.offer.messageLabel')}</span>
            <textarea rows={2} maxLength={500} value={message} onChange={(event) => setMessage(event.target.value)} />
            <small>{t('deals.noContactHint')}</small>
          </label>
          <button type="submit" className="deals-button" disabled={busy}>{t('deals.offers.sendCounter')}</button>
        </form>
      )}
      {error && <p role="alert" className="deals-error">{error}</p>}
    </li>
  );
}
