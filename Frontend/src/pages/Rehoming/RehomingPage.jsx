import '../Tools/ToolPage.css';
import './RehomingPage.css';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getListingsPage, isLoggedIn } from '../../api/listingsApi';
import ListingCard from '../../components/listings/ListingCard';
import ListingGrid from '../../components/listings/ListingGrid';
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
    <div className="tool-page rehoming-page">
      <div className="tool-page-inner rehoming-page-inner">
        <h1>{t('rehoming.title')}</h1>
        <p className="tool-page-lead">{t('rehoming.lead')}</p>
        <div className="tool-actions">
          {isLoggedIn()
            ? <Link to={NEW_REHOMING_PATH} className="tool-primary">{t('rehoming.postAction')}</Link>
            : <Link to={`/signin?next=${encodeURIComponent(NEW_REHOMING_PATH)}`}>{t('rehoming.signInToPost')}</Link>}
        </div>

        <section className="tool-card" aria-labelledby="rehoming-guidelines">
          <h2 id="rehoming-guidelines">{t('rehoming.guidelinesHeading')}</h2>
          <ul className="rehoming-guidelines">
            {GUIDELINES.map((key) => <li key={key}>{t(`rehoming.guidelines.${key}`)}</li>)}
          </ul>
        </section>

        <section aria-labelledby="rehoming-list">
          <h2 id="rehoming-list">{t('rehoming.listHeading')}</h2>
          {feed.error && (
            <div className="tool-card">
              <p className="tool-error" role="alert">{errorText(t, feed.error)}</p>
              <div className="tool-actions"><button type="button" onClick={() => loadPage(1)}>{t('listings.retry')}</button></div>
            </div>
          )}
          {!feed.loading && !feed.error && feed.listings.length === 0 && <p className="tool-page-lead">{t('rehoming.empty')}</p>}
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
