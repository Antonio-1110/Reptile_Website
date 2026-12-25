import '../Tools/ToolPage.css';
import './Hatches.css';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { isLoggedIn } from '../../api/authApi';
import { getHatchPlansPage, getJoinedHatchPlans, getMyHatchPlans } from '../../api/hatchesApi';
import { errorText, toErrorState } from '../../utils/errorState';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import SectionHeading from '../../components/ui/SectionHeading';
import HatchPlanCard from './HatchPlanCard';
import HatchPlanForm from './HatchPlanForm';

// Hatch waitlists: breeders announce planned pairings; buyers get in line before the eggs hatch.
export default function HatchesPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const signedIn = isLoggedIn();
  const [feed, setFeed] = useState({ plans: [], next: 1, loading: true, error: null });
  const [mine, setMine] = useState([]);
  const [joined, setJoined] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [announced, setAnnounced] = useState(false);

  const loadPage = useCallback((page) => {
    setFeed((current) => ({ ...current, loading: true, error: null }));
    getHatchPlansPage({ page })
      .then((payload) => setFeed((current) => ({
        plans: page === 1 ? payload.results : [...current.plans, ...payload.results],
        next: payload.next ? page + 1 : null,
        loading: false,
        error: null,
      })))
      .catch((error) => setFeed((current) => ({ ...current, loading: false, error: toErrorState(error, 'hatches.loadError') })));
  }, []);

  useEffect(() => {
    loadPage(1);
    if (signedIn) {
      getMyHatchPlans().then(setMine).catch(() => {});
      getJoinedHatchPlans().then(setJoined).catch(() => {});
    }
  }, [loadPage, signedIn]);

  const created = (plan) => {
    setMine((current) => [plan, ...current]);
    setShowForm(false);
    setAnnounced(true);
    loadPage(1);
  };

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero
          title={t('hatches.title')}
          lead={t('hatches.lead')}
          scene="hatches"
          tone="moss"
          actions={(
            <>
              {signedIn
                ? <button type="button" onClick={() => setShowForm((open) => !open)} aria-expanded={showForm}>{t('hatches.announce')}</button>
                : <Link to={`/signin?next=${encodeURIComponent(location.pathname)}`}>{t('hatches.signInToAnnounce')}</Link>}
              <Link to="/tools/pairing-calculator">{t('pairing.footerLink')}</Link>
            </>
          )}
        />
        {announced && <p className="tool-success" role="status">{t('hatches.announced')}</p>}
        {showForm && <HatchPlanForm onCreated={created} />}

        {joined.length > 0 && (
          <section aria-labelledby="hatches-joined">
            <SectionHeading id="hatches-joined" title={t('hatches.joined')} count={joined.length} />
            <ul className="tool-list">{joined.map((plan) => <HatchPlanCard key={plan.id} plan={plan} />)}</ul>
          </section>
        )}

        {mine.length > 0 && (
          <section aria-labelledby="hatches-mine">
            <SectionHeading id="hatches-mine" title={t('hatches.mine')} count={mine.length} />
            <ul className="tool-list">{mine.map((plan) => <HatchPlanCard key={plan.id} plan={plan} showBreeder={false} />)}</ul>
          </section>
        )}

        <section aria-labelledby="hatches-all">
          <SectionHeading id="hatches-all" title={t('hatches.open')} />
          {feed.error && (
            <EmptyState tone="error" title={errorText(t, feed.error)} actions={<button type="button" onClick={() => loadPage(1)}>{t('hatches.retry')}</button>} />
          )}
          {!feed.loading && !feed.error && feed.plans.length === 0 && (
            <EmptyState
              art="snake"
              title={t('hatches.empty')}
              actions={(
                <>
                  {/* The page's own next step first: a breeder who came to announce a pairing. */}
                  {signedIn
                    ? <button type="button" onClick={() => { setShowForm(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{t('hatches.announce')}</button>
                    : <Link to={`/signin?next=${encodeURIComponent(location.pathname)}`}>{t('hatches.signInToAnnounce')}</Link>}
                  <Link to="/marketplace">{t('navigation.browseMarketplace')}</Link>
                </>
              )}
            />
          )}
          <ul className="tool-list">{feed.plans.map((plan) => <HatchPlanCard key={plan.id} plan={plan} />)}</ul>
          {feed.loading && <p className="tool-page-lead" role="status">{t('hatches.loading')}</p>}
          {!feed.loading && feed.next && (
            <div className="tool-actions"><button type="button" onClick={() => loadPage(feed.next)}>{t('hatches.loadMore')}</button></div>
          )}
        </section>
      </div>
    </div>
  );
}
