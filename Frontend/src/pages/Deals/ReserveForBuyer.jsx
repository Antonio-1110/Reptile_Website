import './Deals.css';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { getListing } from '../../api/listingsApi';
import { reserveForInquiry } from '../../api/dealsApi';

// On a received inquiry: the seller agreed a sale with this buyer (by chat, on the phone) and reserves
// the animal for them, which opens a deal page for the meet-up and the hand-over checklist.
export default function ReserveForBuyer({ inquiry }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [animals, setAnimals] = useState([]);
  const [animal, setAnimal] = useState('');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const start = async () => {
    setError('');
    setBusy(true);
    try {
      const listing = await getListing(inquiry.listing.id, inquiry.listing.category);
      const forSale = listing.clutch.filter((item) => item.status === 'available');
      setAnimals(forSale);
      setAnimal(forSale.length === 1 ? String(forSale[0].id) : '');
      setPrice(listing.price != null && !listing.clutch.length ? String(Math.round(Number(listing.price))) : '');
      setOpen(true);
    } catch (requestError) {
      setError(requestError.message || t('deals.reserve.error'));
    } finally {
      setBusy(false);
    }
  };

  const reserve = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const deal = await reserveForInquiry({ inquiry: inquiry.id, clutchAnimal: animal ? Number(animal) : null, price });
      navigate(`/deals/${deal.id}`);
    } catch (requestError) {
      setError(requestError.message || t('deals.reserve.error'));
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <div className="deals-reserve">
        <button type="button" className="deals-button is-quiet" disabled={busy} onClick={start}>
          {busy ? t('auctions.pleaseWait') : t('deals.reserve.open')}
        </button>
        {error && <p role="alert" className="deals-error">{error}</p>}
      </div>
    );
  }

  return (
    <form className="deals-reserve deals-form" onSubmit={reserve}>
      <p className="deals-muted">{t('deals.reserve.intro')}</p>
      {animals.length > 0 && (
        <label>
          <span>{t('deals.offer.whichAnimal')}</span>
          <select value={animal} onChange={(event) => setAnimal(event.target.value)} required>
            <option value="">{t('deals.offer.pickAnimal')}</option>
            {animals.map((item, index) => <option key={item.id} value={item.id}>{item.label || t('deals.offer.animalNumber', { number: index + 1 })}</option>)}
          </select>
        </label>
      )}
      <label>
        <span>{t('deals.reserve.price')}</span>
        <input type="number" min="0" step="1" inputMode="numeric" value={price} onChange={(event) => setPrice(event.target.value)} />
      </label>
      {error && <p role="alert" className="deals-error">{error}</p>}
      <div className="deals-actions">
        <button type="submit" className="deals-button" disabled={busy}>{busy ? t('auctions.pleaseWait') : t('deals.reserve.confirm')}</button>
        <button type="button" className="deals-button is-quiet" disabled={busy} onClick={() => setOpen(false)}>{t('deals.cancel')}</button>
      </div>
    </form>
  );
}
