import '../Tools/ToolPage.css';
import './RehomingPage.css';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getListingsPage, isLoggedIn } from '../../api/listingsApi';
import ListingCard from '../../components/listings/ListingCard';
import ListingGrid from '../../components/listings/ListingGrid';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import SectionHeading from '../../components/ui/SectionHeading';
import { errorText, toErrorState } from '../../utils/errorState';

const GUIDELINES = ['ask', 'ready', 'free', 'legal'];
const NEW_REHOMING_PATH = '/postinput?rehoming=1';

// The rehoming section: free adoptions for animals whose owners can't keep them. They're ordinary
// live-animal listings marked as rehoming (free, never auctioned), so photos, inquiries and reports
// work as they do for any listing.
export default function RehomingPage() {
  const { t } = useTranslation();
  const [feed, setFeed] = useState({ listings: [], next: 1, loading: true, error: null });

  const loadPage = useCallback((page) => {
    setFeed((current) => ({ ...current, loading: true, error: null }));
    getListingsPage({ rehoming: true, page })
      .then(({ results, hasMore }) => setFeed((current) => ({
        listings: page === 1 ? results : [...current.listings, ...results],
        next: hasMore ? page + 1 : null,
        loading: false,
        error: null,
      })))
      .catch((error) => setFeed((current) => ({ ...current, loading: false, error: toErrorState(error, 'rehoming.loadError') })));
  }, []);

  useEffect(() => {
    loadPage(1);
  }, [loadPage]);

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero
          title={t('rehoming.title')}
          lead={t('rehoming.lead')}
          scene="rehoming"
          tone="clay"
          actions={isLoggedIn()
            ? <Link to={NEW_REHOMING_PATH}>{t('rehoming.postAction')}</Link>
            : <Link to={`/signin?next=${encodeURIComponent(NEW_REHOMING_PATH)}`}>{t('rehoming.signInToPost')}</Link>}
        />

        <section className="rehoming-guide" data-tone="amber" aria-labelledby="rehoming-guidelines">
          <h2 id="rehoming-guidelines">{t('rehoming.guidelinesHeading')}</h2>
          <ul>
            {GUIDELINES.map((key) => <li key={key}>{t(`rehoming.guidelines.${key}`)}</li>)}
          </ul>
        </section>

        <section aria-labelledby="rehoming-list">
          <SectionHeading id="rehoming-list" title={t('rehoming.listHeading')} />
          {feed.error && (
            <EmptyState
              tone="error"
              title={errorText(t, feed.error)}
              actions={<button type="button" onClick={() => loadPage(1)}>{t('listings.retry')}</button>}
            />
          )}
          {!feed.loading && !feed.error && feed.listings.length === 0 && (
            <EmptyState
              art="lizard"
              color="clay"
              title={t('rehoming.empty')}
              actions={(
                <>
                  {isLoggedIn()
                    ? <Link to={NEW_REHOMING_PATH}>{t('rehoming.postAction')}</Link>
                    : <Link to={`/signin?next=${encodeURIComponent(NEW_REHOMING_PATH)}`}>{t('rehoming.signInToPost')}</Link>}
                  <Link to="/marketplace">{t('siteFooter.browse')}</Link>
                </>
              )}
            />
          )}
          {feed.listings.length > 0 && (
            <ListingGrid>
              {feed.listings.map((listing) => <ListingCard key={listing.id} animal={listing} />)}
            </ListingGrid>
          )}
          {feed.loading && <p className="tool-page-lead" role="status">{t('rehoming.loading')}</p>}
          {!feed.loading && feed.next && (
            <div className="tool-actions rehoming-more"><button type="button" onClick={() => loadPage(feed.next)}>{t('rehoming.loadMore')}</button></div>
          )}
        </section>
      </div>
    </div>
  );
}
