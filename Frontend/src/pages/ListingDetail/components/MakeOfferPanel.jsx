import './ActionPanels.css';
import './MakeOfferPanel.css';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { isLoggedIn } from '../../../api/listingsApi';
import { makeOffer } from '../../../api/dealsApi';
import { expoName } from '../../../utils/expoName';

// "Make an offer" (and "Propose a swap" when the seller takes trades) on a fixed-price listing. The
// offer reaches the seller without anyone's contact details; those are shared on the deal page only
// once the seller accepts. For a clutch, the buyer picks which animal.
export default function MakeOfferPanel({ listing, category, onToast, pickupExpos = [] }) {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const animals = listing.clutch.filter((animal) => animal.status === 'available');
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState('price');
  const [amount, setAmount] = useState('');
  const [swap, setSwap] = useState('');
  const [message, setMessage] = useState('');
  const [animal, setAnimal] = useState(animals.length === 1 ? String(animals[0].id) : '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [pickupExpo, setPickupExpo] = useState('');

  if (!isLoggedIn()) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Link className="action-panel-secondary action-panel-link" to={`/signin?next=${next}`}>{t('deals.offer.signIn')}</Link>;
  }
  if (sent) {
    return (
      <div className="action-panel-hint" role="status">
        {t('deals.offer.sent')} <Link to="/offers?tab=sent">{t('deals.offer.viewOffers')}</Link>
      </div>
    );
  }
  if (!open) {
    return (
      <div className="action-panel-row">
        <button type="button" className="action-panel-secondary make-offer-open" onClick={() => { setKind('price'); setOpen(true); }}>
          {t('deals.offer.open')}
        </button>
        {listing.openToTrades && (
          <button type="button" className="action-panel-secondary make-offer-open" onClick={() => { setKind('swap'); setOpen(true); }}>
            {t('deals.offer.openSwap')}
          </button>
        )}
      </div>
    );
  }

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await makeOffer({
        listingType: category, listingId: listing.id, clutchAnimal: animal ? Number(animal) : null,
        kind, amount, swapDescription: kind === 'swap' ? swap : '', message, pickupExpo: pickupExpo ? Number(pickupExpo) : null,
      });
      setSent(true);
      onToast(t('deals.offer.sentToast'));
    } catch (requestError) {
      setError(requestError.message || t('deals.offer.error'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <form className="action-panel-card make-offer" onSubmit={submit}>
      <div className="action-panel-heading">{kind === 'swap' ? t('deals.offer.swapHeading') : t('deals.offer.heading')}</div>
      <p>{t('deals.offer.intro')}</p>
      {animals.length > 1 && (
        <label className="make-offer-field">
          <span>{t('deals.offer.whichAnimal')}</span>
          <select value={animal} onChange={(event) => setAnimal(event.target.value)} required>
            <option value="">{t('deals.offer.pickAnimal')}</option>
            {animals.map((item, index) => (
              <option key={item.id} value={item.id}>{item.label || t('deals.offer.animalNumber', { number: index + 1 })}{item.genetics ? ` · ${item.genetics}` : ''}</option>
            ))}
          </select>
        </label>
      )}
      {kind === 'swap' && (
        <label className="make-offer-field">
          <span>{t('deals.offer.swapLabel')}</span>
          <textarea value={swap} maxLength={500} rows={3} onChange={(event) => setSwap(event.target.value)} required placeholder={t('deals.offer.swapPlaceholder')} />
          {listing.tradeWants && <small>{t('deals.trades.sellerWants', { wants: listing.tradeWants })}</small>}
        </label>
      )}
      <label className="make-offer-field">
        <span>{kind === 'swap' ? t('deals.offer.cashLabel') : t('deals.offer.amountLabel')}</span>
        <input type="number" min="0" step="1" inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value)} required={kind === 'price'} />
      </label>
      {/* Expo pickup: the seller said they're bringing this; accepting books the hand-over there. */}
      {pickupExpos.length > 0 && (
        <label className="make-offer-field">
          <span>{t('expoPickup.collectLabel')}</span>
          <select value={pickupExpo} onChange={(event) => setPickupExpo(event.target.value)}>
            <option value="">{t('expoPickup.arrangeLater')}</option>
            {pickupExpos.map((expo) => (
              <option key={expo.id} value={expo.id}>{t('expoPickup.collectAt', { expo: expoName(expo, i18n.resolvedLanguage) })}</option>
            ))}
          </select>
        </label>
      )}
      <label className="make-offer-field">
        <span>{t('deals.offer.messageLabel')}</span>
        <textarea value={message} maxLength={500} rows={2} onChange={(event) => setMessage(event.target.value)} />
        <small>{t('deals.noContactHint')}</small>
      </label>
      {error && <p role="alert" className="action-panel-error">{error}</p>}
      <div className="action-panel-row">
        <button type="submit" className="action-panel-primary" disabled={loading}>
          {loading ? t('auctions.pleaseWait') : t('deals.offer.send')}
        </button>
        <button type="button" className="action-panel-secondary" disabled={loading} onClick={() => setOpen(false)}>
          {t('deals.cancel')}
        </button>
      </div>
    </form>
  );
}
