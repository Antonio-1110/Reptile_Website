import '../Tools/ToolPage.css';
import './Deals.css';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { isLoggedIn } from '../../api/listingsApi';
import { getDeals, getOffers } from '../../api/dealsApi';
import { formatDateTime, formatMoney } from '../../utils/auctionFormat';
import { errorText, toErrorState } from '../../utils/errorState';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import ListingMedia from './ListingMedia';
import OfferCard from './OfferCard';
import { STATUS_TONES } from './statusTones';

const TABS = ['received', 'sent', 'deals'];

// Offers waiting on the viewer come first, then other open ones. Sorted once, when loaded, so a card
// doesn't jump away as soon as it's answered.
const urgency = (offer) => (offer.status !== 'pending' ? 2 : offer.turn === offer.my_side ? 0 : 1);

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
    request
      .then((results) => setItems(currentTab === 'deals' ? results : [...results].sort((a, b) => urgency(a) - urgency(b))))
     .catch((requestError) => setError(toErrorState(requestError, 'deals.loadError')));
  }, []);

  useEffect(() => {
    if (isLoggedIn()) load(tab);
  }, [load, tab]);

  if (!isLoggedIn()) {
    return (
      <div className="tool-page">
        <div className="tool-page-inner">
          <PageHero
            title={t('deals.title')}
            lead={t('deals.subtitle')}
            scene="offers"
            tone="clay"
            actions={<Link to={`/signin?next=${encodeURIComponent('/offers')}`}>{t('auth.signIn')}</Link>}
          />
        </div>
      </div>
    );
  }

  const replace = (updated) => setItems((current) => current.map((item) => (item.id === updated.id ? updated : item)));
  const emptyLink = tab === 'received'
    ? <Link to="/my-listings">{t('salesRecord.myListings')}</Link>
    : <Link to="/marketplace">{t('inquiries.browse')}</Link>;

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero
          title={t('deals.title')}
          lead={t('deals.subtitle')}
          scene="offers"
          tone="clay"
          actions={(
            <>
              <Link to="/marketplace">{t('inquiries.browse')}</Link>
              <Link to="/my-listings">{t('salesRecord.myListings')}</Link>
            </>
          )}
        />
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
          <EmptyState tone="error" title={errorText(t, error)} actions={<button type="button" onClick={() => load(tab)}>{t('listings.retry')}</button>} />
        )}
        {items === null && !error && <p className="tool-page-lead" role="status">{t('deals.loading')}</p>}
        {items && items.length === 0 && (
          <EmptyState scene="offers" color="clay" title={t(`deals.tabs.${tab}`)} actions={emptyLink}>
            {t(`deals.empty.${tab}`)}
          </EmptyState>
        )}
        {items && items.length > 0 && (
          <ul className="record-list">
            {tab === 'deals'
              ? items.map((deal) => (
                <li key={deal.id} className={`tool-card deal-card${deal.status === 'reserved' ? ' needs-action' : ''}`} data-tone={deal.status === 'reserved' ? 'amber' : undefined}>
                  <div className="record-head">
                    <ListingMedia image={deal.listing.thumbnail} title={deal.listing.title} />
                    <div className="record-head-text">
                      <div className="record-badges">
                        <span className="tool-badge" data-tone={STATUS_TONES[deal.status]}>{t(`deals.deal.status.${deal.status}`)}</span>
                      </div>
                      <h2><Link className="tool-card-link" to={`/deals/${deal.id}`}>{deal.listing.title}</Link></h2>
                      <p className="deals-muted">
                        {deal.my_side === 'seller' ? t('deals.deal.soldTo', { name: deal.counterpart.username }) : t('deals.deal.boughtFrom', { name: deal.counterpart.username })}
                      </p>
                    </div>
                  </div>
                  {deal.price != null && <p className="record-money"><strong>{formatMoney(deal.price, 'TWD', language)}</strong></p>}
                  {deal.status === 'reserved' && (
                    <p className="deals-muted">{t('deals.deal.reservedUntil', { date: formatDateTime(new Date(deal.reserved_until), language) })}</p>
                  )}
                </li>
              ))
              : items.map((offer) => <OfferCard key={offer.id} offer={offer} onChange={replace} />)}
          </ul>
        )}
      </div>
    </div>
  );
}
