import './Deals.css';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { isLoggedIn } from '../../api/listingsApi';
import { getDeals, getOffers } from '../../api/dealsApi';
import { formatDateTime, formatMoney } from '../../utils/auctionFormat';
import { errorText, toErrorState } from '../../utils/errorState';
import OfferCard from './OfferCard';

const TABS = ['received', 'sent', 'deals'];

// "Offers and deals": offers the user received and sent, and their deals (reserved, handed over,
// cancelled). Everything here is private to the two sides.
export default function OffersPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.includes(searchParams.get('tab')) ? searchParams.get('tab') : 'received';
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback((currentTab) => {
    setItems(null);
    setError(null);
    const request = currentTab === 'deals' ? getDeals() : getOffers({ role: currentTab === 'sent' ? 'buyer' : 'seller' });
    request.then(setItems).catch((requestError) => setError(toErrorState(requestError, 'deals.loadError')));
  }, []);

  useEffect(() => {
    if (isLoggedIn()) load(tab);
  }, [load, tab]);

  if (!isLoggedIn()) {
    return (
      <div className="deals-page">
        <div className="deals-inner">
          <h1>{t('deals.title')}</h1>
          <Link to={`/signin?next=${encodeURIComponent('/offers')}`}>{t('auth.signIn')}</Link>
        </div>
      </div>
    );
  }

  const replace = (updated) => setItems((current) => current.map((item) => (item.id === updated.id ? updated : item)));

  return (
    <div className="deals-page">
      <div className="deals-inner">
        <h1>{t('deals.title')}</h1>
        <p className="deals-muted">{t('deals.subtitle')}</p>
        <div className="deals-tabs" role="tablist" aria-label={t('deals.tabsLabel')}>
          {TABS.map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              className={`deals-tab${tab === name ? ' is-selected' : ''}`}
              onClick={() => setSearchParams({ tab: name }, { replace: true })}
            >
              {t(`deals.tabs.${name}`)}
            </button>
          ))}
        </div>

        {error && (
          <p role="alert" className="deals-error">
            {errorText(t, error)}{' '}
            <button type="button" className="deals-link-button" onClick={() => load(tab)}>{t('listings.retry')}</button>
          </p>
        )}
        {items === null && !error && <p className="deals-muted" role="status">{t('deals.loading')}</p>}
        {items && items.length === 0 && (
          <div className="deals-empty">
            <p>{t(`deals.empty.${tab}`)}</p>
            {tab !== 'received' && <Link to="/marketplace">{t('inquiries.browse')}</Link>}
          </div>
        )}
        {items && items.length > 0 && (
          <ul className="deals-list">
            {tab === 'deals'
              ? items.map((deal) => (
                <li key={deal.id} className={`deals-card${deal.status === 'reserved' ? ' needs-action' : ''}`}>
                  <div className="deals-card-head">
                    {deal.listing.thumbnail && <img src={deal.listing.thumbnail} alt="" className="deals-thumb" />}
                    <div>
                      <h2><Link to={`/deals/${deal.id}`}>{deal.listing.title}</Link></h2>
                      <p className="deals-muted">
                        {deal.my_side === 'seller' ? t('deals.deal.soldTo', { name: deal.counterpart.username }) : t('deals.deal.boughtFrom', { name: deal.counterpart.username })}
                        {deal.price != null && <> · {formatMoney(deal.price, 'TWD', language)}</>}
                      </p>
                      {deal.status === 'reserved' && (
                        <p className="deals-muted">{t('deals.deal.reservedUntil', { date: formatDateTime(new Date(deal.reserved_until), language) })}</p>
                      )}
                    </div>
                    <span className={`deals-status deals-status--${deal.status}`}>{t(`deals.deal.status.${deal.status}`)}</span>
                  </div>
                </li>
              ))
              : items.map((offer) => <OfferCard key={offer.id} offer={offer} onChange={replace} />)}
          </ul>
        )}
      </div>
    </div>
  );
}
