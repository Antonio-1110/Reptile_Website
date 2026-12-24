import './Tools/ToolPage.css';
import './Deals/Deals.css';
import './MyOrdersPage.css';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getMyOrdersPage } from '../api/auctionsApi';
import { isLoggedIn } from '../api/authApi';
import { formatDateTime, formatMoney } from '../utils/auctionFormat';
import { errorText, toErrorState } from '../utils/errorState';
import { Link } from 'react-router';
import useFeature from '../hooks/useFeature';
import EmptyState from '../components/ui/EmptyState';
import PageHero from '../components/ui/PageHero';
import ListingMedia from './Deals/ListingMedia';

const TABS = ['', 'buyer', 'seller'];

// The deadline that matters next for each status, and the order field holding it.
const DEADLINES = {
  offered: 'paymentDueAt',
  awaiting_payment: 'paymentDueAt',
  paid: 'handoverDueAt',
  handed_over: 'confirmDueAt',
};

// Whether the viewer has something to do on the order (the listing page has the buttons).
function needsAction(order) {
  // In a direct auction the buyer pays the seller, who then confirms the payment on the listing page.
  if (order.paymentMode === 'direct' && order.status === 'awaiting_payment') return order.role === 'seller';
  if (order.role === 'buyer') return ['offered', 'awaiting_payment', 'handed_over'].includes(order.status);
  if (order.status === 'paid') return true;
  return order.status === 'buyer_defaulted' && !order.runnerUpDecision && Boolean(order.runnerUpAmount);
}

// The order's actions live on the listing page. Equipment goes through /auctions/:id, which redirects
// to the listing's page.
function orderHref(order) {
  return order.listing.category === 'live_animal' ? `/posts/${order.listing.id}` : `/auctions/${order.auctionId}`;
}

// Every sale the user is part of, as buyer or seller, newest first. Orders used to be visible only on
// the listing page and in emails.
export default function MyOrdersPage() {
  const { t, i18n } = useTranslation();
  const auctionsOn = useFeature('auctions');
  const language = i18n.resolvedLanguage;
  const [role, setRole] = useState('');
  const [feed, setFeed] = useState({ orders: null, count: 0, nextPage: 1, loading: true, error: null });

  const load = useCallback((page, currentRole) => {
    setFeed((current) => ({ ...current, loading: true, error: null }));
    getMyOrdersPage({ role: currentRole, page })
      .then(({ results, count, hasMore }) => setFeed((current) => ({
        orders: page === 1 ? results : [...(current.orders || []), ...results],
        count,
        nextPage: hasMore ? page + 1 : null,
        loading: false,
        error: null,
      })))
      .catch((error) => setFeed((current) => ({ ...current, loading: false, error: toErrorState(error, 'myOrders.loadError') })));
  }, []);

  useEffect(() => {
    if (isLoggedIn()) load(1, role);
  }, [load, role]);

  if (!isLoggedIn()) {
    return (
      <div className="tool-page">
        <div className="tool-page-inner">
          <PageHero
            title={t('myOrders.signedOutTitle')}
            scene="shop"
            tone="amber"
            actions={<Link to="/signin?next=/orders">{t('auth.signIn')}</Link>}
          />
        </div>
      </div>
    );
  }

  const { orders } = feed;
  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero
          title={t('myOrders.title')}
          lead={t('myOrders.subtitle')}
          scene="shop"
          tone="amber"
          actions={(
            <>
              {auctionsOn && <Link to="/auctions">{t('myOrders.browseAuctions')}</Link>}
              <Link to="/offers">{t('deals.title')}</Link>
            </>
          )}
        />

        <div className="deals-tabs" role="tablist" aria-label={t('myOrders.tabsLabel')}>
          {TABS.map((tab) => (
            <button
              key={tab || 'all'}
              type="button"
              role="tab"
              aria-selected={role === tab}
              className={`deals-tab${role === tab ? ' is-selected' : ''}`}
              onClick={() => setRole(tab)}
            >
              {t(`myOrders.tabs.${tab || 'all'}`)}
            </button>
          ))}
        </div>

        {feed.error && (
          <EmptyState
            tone="error"
            title={errorText(t, feed.error)}
            actions={<button type="button" onClick={() => load(orders ? feed.nextPage || 1 : 1, role)}>{t('listings.retry')}</button>}
          />
        )}
        {orders === null && feed.loading && <p className="tool-page-lead">{t('myOrders.loading')}</p>}
        {orders && orders.length === 0 && !feed.loading && (
          <EmptyState
            art="turtle"
            color="amber"
            title={t(`myOrders.tabs.${role || 'all'}`)}
            actions={auctionsOn
              ? <Link to="/auctions">{t('myOrders.browseAuctions')}</Link>
              : <Link to="/marketplace">{t('inquiries.browse')}</Link>}
          >
            {t(`myOrders.empty.${role || 'all'}`)}
          </EmptyState>
        )}

        {orders && orders.length > 0 && (
          <ul className={`record-list my-orders-list${feed.loading ? ' is-refreshing' : ''}`}>
            {orders.map((order) => {
              const deadlineField = DEADLINES[order.status];
              const deadline = deadlineField && order[deadlineField];
              const actionNeeded = needsAction(order);
              return (
                <li key={order.id} className={`tool-card my-orders-row${actionNeeded ? ' needs-action' : ''}`} data-tone={actionNeeded ? 'amber' : undefined}>
                  <div className="record-head">
                    <ListingMedia title={order.listing.title} />
                    <div className="record-head-text">
                      <div className="record-badges">
                        {actionNeeded && <span className="tool-badge record-flag">{t('myOrders.actionNeeded')}</span>}
                        <span className="tool-badge" data-tone={order.role === 'buyer' ? 'teal' : 'plum'}>{t(`myOrders.role.${order.role}`)}</span>
                      </div>
                      <h2><Link to={orderHref(order)}>{order.listing.title}</Link></h2>
                      <p className="my-orders-state">{t([
                        ...(order.paymentMode === 'direct' ? [`directAuctions.myOrders.${order.role}.${order.status}`] : []),
                        `myOrders.status.${order.role}.${order.status}`,
                      ])}</p>
                    </div>
                  </div>
                  <p className="record-money">
                    <strong>{formatMoney(order.price, order.currency, language)}</strong>
                    <span className="deals-muted">{formatDateTime(order.createdAt, language)}</span>
                  </p>
                  {deadline && (
                    <p className="my-orders-deadline">
                      {t(`myOrders.deadline.${order.role}.${deadlineField}`, { date: formatDateTime(deadline, language) })}
                    </p>
                  )}
                  <div className="tool-actions">
                    <Link to={orderHref(order)} className={actionNeeded ? 'tool-primary' : undefined}>{t('myOrders.open')}</Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {orders && feed.nextPage && !feed.error && (
          <div className="tool-actions">
            <button type="button" disabled={feed.loading} onClick={() => load(feed.nextPage, role)}>
              {feed.loading ? t('myOrders.loading') : t('myOrders.loadMore')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
