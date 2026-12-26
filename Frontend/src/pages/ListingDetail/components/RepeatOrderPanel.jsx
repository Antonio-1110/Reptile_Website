import './KeeperPanels.css';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { isLoggedIn } from '../../../api/authApi';
import { createRepeatOrder } from '../../../api/keeperToolsApi';
import { todayIso } from '../../../api/passportsApi';

const RHYTHMS = [7, 14, 21, 28];

// On a feeder listing: ask the seller to send the same order every few weeks. Contact details are
// swapped only once the seller accepts; both then get a reminder on each delivery day.
export default function RepeatOrderPanel({ listing, className = '' }) {
  const { t } = useTranslation();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [quantity, setQuantity] = useState('');
  const [everyDays, setEveryDays] = useState('14');
  const [nextDue, setNextDue] = useState(todayIso());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (!quantity.trim()) {
      setError(t('repeatOrders.quantityNeeded'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await createRepeatOrder({ listing: listing.id, quantity, everyDays, nextDue, note });
      setSent(true);
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  };

  const next = encodeURIComponent(`${location.pathname}${location.search}`);
  return (
    <section className={`repeat-order-panel ${className}`.trim()} aria-labelledby="repeat-order-title" data-tone="amber">
      <h2 id="repeat-order-title">{t('repeatOrders.panelTitle')}</h2>
      <p>{t('repeatOrders.panelHint')}</p>
      {sent ? (
        <p role="status">{t('repeatOrders.sent')} <Link to="/repeat-orders">{t('repeatOrders.viewAll')}</Link></p>
      ) : !isLoggedIn() ? (
        <Link to={`/signin?next=${next}`}>{t('repeatOrders.signIn')}</Link>
      ) : !open ? (
        <button type="button" onClick={() => setOpen(true)}>{t('repeatOrders.open')}</button>
      ) : (
        <form className="repeat-order-form" onSubmit={submit} noValidate>
          <label>
            <span>{t('repeatOrders.quantity')}</span>
            <input value={quantity} maxLength={100} onChange={(event) => setQuantity(event.target.value)} placeholder={t('repeatOrders.quantityPlaceholder')} required />
          </label>
          <label>
            <span>{t('repeatOrders.every')}</span>
            <select value={everyDays} onChange={(event) => setEveryDays(event.target.value)}>
              {RHYTHMS.map((days) => <option key={days} value={days}>{t('repeatOrders.everyWeeks', { count: days / 7 })}</option>)}
            </select>
          </label>
          <label>
            <span>{t('repeatOrders.firstDate')}</span>
            <input type="date" value={nextDue} min={todayIso()} onChange={(event) => setNextDue(event.target.value)} />
          </label>
          <label>
            <span>{t('repeatOrders.note')}</span>
            <input value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} />
            <small>{t('deals.noContactHint')}</small>
          </label>
          {error && <p className="action-panel-error" role="alert">{error}</p>}
          <div className="repeat-order-actions">
            <button type="submit" disabled={busy}>{busy ? t('auctions.pleaseWait') : t('repeatOrders.send')}</button>
            <button type="button" disabled={busy} onClick={() => setOpen(false)}>{t('deals.cancel')}</button>
          </div>
        </form>
      )}
    </section>
  );
}
