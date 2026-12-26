import '../Tools/ToolPage.css';
import './Feeders.css';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getListingsPage, isLoggedIn } from '../../api/listingsApi';
import ListingCard from '../../components/listings/ListingCard';
import ListingGrid from '../../components/listings/ListingGrid';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import SectionHeading from '../../components/ui/SectionHeading';
import usePageMeta from '../../hooks/usePageMeta';
import { errorText, toErrorState } from '../../utils/errorState';

const FEEDER_FILTERS = { equipmentTypes: ['feeders'] };
const SELL_PATH = '/postinput';

// Feeders: live and frozen food listed as equipment in the "feeders" category. Keepers who buy the
// same thing every few weeks can set up a repeat order from the listing page.
export default function FeedersPage() {
  const { t } = useTranslation();
  usePageMeta(t('feeders.title'), t('feeders.lead'));
  const [feed, setFeed] = useState({ listings: [], next: 1, loading: true, error: null });
  const signedIn = isLoggedIn();

  const loadPage = useCallback((page) => {
    setFeed((current) => ({ ...current, loading: true, error: null }));
    getListingsPage({ category: 'equipment', filters: FEEDER_FILTERS, page })
      .then(({ results, hasMore }) => setFeed((current) => ({
        listings: page === 1 ? results : [...current.listings, ...results],
        next: hasMore ? page + 1 : null,
        loading: false,
        error: null,
      })))
      .catch((error) => setFeed((current) => ({ ...current, loading: false, error: toErrorState(error, 'feeders.loadError') })));
  }, []);

  useEffect(() => { loadPage(1); }, [loadPage]);

  const sellLink = (className) => (
    <Link className={className} to={signedIn ? SELL_PATH : `/signin?next=${encodeURIComponent(SELL_PATH)}`}>{t('feeders.sell')}</Link>
  );

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero
          title={t('feeders.title')}
          lead={t('feeders.lead')}
          scene="shop"
          tone="amber"
          actions={(
            <>
              {signedIn && <Link to="/repeat-orders">{t('feeders.myRepeatOrders')}</Link>}
              {sellLink()}
            </>
          )}
        />

        <ol className="feeders-steps" aria-label={t('feeders.howTitle')}>
          {['step1', 'step2', 'step3'].map((step, index) => (
            <li key={step} className="tool-card" data-tone="amber">
              <span className="feeders-step-number" aria-hidden="true">{index + 1}</span>
              <p>{t(`feeders.steps.${step}`)}</p>
            </li>
          ))}
        </ol>

        <section aria-labelledby="feeders-list">
          <SectionHeading id="feeders-list" title={t('feeders.listHeading')} />
          {feed.error && <EmptyState tone="error" title={errorText(t, feed.error)} actions={<button type="button" onClick={() => loadPage(1)}>{t('listings.retry')}</button>} />}
          {!feed.loading && !feed.error && feed.listings.length === 0 && (
            <EmptyState scene="shop" color="amber" title={t('feeders.empty')} actions={sellLink('empty-state-primary')}>{t('feeders.emptyHint')}</EmptyState>
          )}
          {feed.listings.length > 0 && (
            <ListingGrid>
              {feed.listings.map((listing) => <ListingCard key={listing.id} animal={listing} />)}
            </ListingGrid>
          )}
          {feed.loading && <p className="tool-page-lead" role="status">{t('sellerTools.loading')}</p>}
          {!feed.loading && feed.next && <div className="tool-actions"><button type="button" onClick={() => loadPage(feed.next)}>{t('sellerTools.loadMore')}</button></div>}
        </section>
      </div>
    </div>
  );
}
