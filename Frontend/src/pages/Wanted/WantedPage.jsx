import '../Tools/ToolPage.css';
import './Wanted.css';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { isLoggedIn } from '../../api/authApi';
import { getMyWanted, getWantedPage } from '../../api/sellerToolsApi';
import { SpeciesTile } from '../../components/art/ReptileArt';
import { speciesTone } from '../../components/art/speciesArt';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import SectionHeading from '../../components/ui/SectionHeading';
import { getLocationKey, getLocationLabel } from '../../constants/locations';
import { getSpeciesLabel } from '../../constants/species';
import { formatDate, formatMoney } from '../../utils/auctionFormat';
import { errorText, toErrorState } from '../../utils/errorState';
import WantedAdForm from './WantedAdForm';

export function WantedAdCard({ ad }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  return (
    <li className="tool-card wanted-card">
      <div className="wanted-card-top" data-tone={speciesTone(ad.speciesName)}>
        <div>
          <p className="wanted-species">{ad.speciesName ? getSpeciesLabel(t, ad.speciesName) : t('sellerTools.wanted.anySpecies')}</p>
          <p className="wanted-budget">
            {ad.budgetMax != null
              ? t('sellerTools.wanted.budget', { amount: formatMoney(ad.budgetMax, 'TWD', language) })
              : t('wantedBoard.openBudget')}
          </p>
        </div>
        <SpeciesTile name={ad.speciesName} />
      </div>
      <h3><Link className="tool-card-link" to={`/wanted/${ad.id}`}>{ad.title}</Link></h3>
      <div className="wanted-card-foot">
        <div className="tool-meta">
          <span>{getLocationLabel(t, getLocationKey(ad.location) || ad.location)}</span>
          <span>@{ad.buyer}</span>
          <span>{formatDate(new Date(ad.createdAt), language)}</span>
        </div>
        {(ad.status === 'closed' || ad.isMine || ad.replied) && (
          <div className="wanted-badges">
            {ad.status === 'closed' && <span className="tool-badge">{t('sellerTools.wanted.closed')}</span>}
            {ad.isMine && <span className="tool-badge" data-tone={ad.replyCount ? 'moss' : undefined}>{t('sellerTools.wanted.replies', { count: ad.replyCount })}</span>}
            {ad.replied && <span className="tool-badge" data-tone="moss">{t('sellerTools.wanted.youReplied')}</span>}
          </div>
        )}
      </div>
    </li>
  );
}

// Wanted ads: buyers say what they're looking for; sellers who have it reply.
export default function WantedPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const signedIn = isLoggedIn();
  const [feed, setFeed] = useState({ ads: [], next: 1, loading: true, error: null });
  const [mine, setMine] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [posted, setPosted] = useState(false);

  const loadPage = useCallback((page) => {
    setFeed((current) => ({ ...current, loading: true, error: null }));
    getWantedPage({ page })
      .then((payload) => setFeed((current) => ({
        ads: page === 1 ? payload.results : [...current.ads, ...payload.results],
        next: payload.next ? page + 1 : null,
        loading: false,
        error: null,
      })))
      .catch((error) => setFeed((current) => ({ ...current, loading: false, error: toErrorState(error, 'sellerTools.wanted.loadError') })));
  }, []);

  useEffect(() => {
    loadPage(1);
    if (signedIn) getMyWanted().then(setMine).catch(() => {});
  }, [loadPage, signedIn]);

  const created = (ad) => {
    setMine((current) => [ad, ...current]);
    setShowForm(false);
    setPosted(true);
    loadPage(1);
  };

  const signInPath = `/signin?next=${encodeURIComponent(location.pathname)}`;
  const postAction = (className) => (signedIn
    ? <button type="button" className={className} onClick={() => setShowForm((open) => !open)} aria-expanded={showForm}>{t('sellerTools.wanted.postAction')}</button>
    : <Link className={className} to={signInPath}>{t('sellerTools.wanted.signInToPost')}</Link>);

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero
          title={t('sellerTools.wanted.title')}
          lead={t('sellerTools.wanted.lead')}
          scene="wanted"
          tone="amber"
          actions={(
            <>
              {postAction()}
              <Link to="/marketplace">{t('navigation.browseMarketplace')}</Link>
            </>
          )}
        />
        {posted && <p className="tool-success" role="status">{t('sellerTools.wanted.posted')}</p>}
        {showForm && <WantedAdForm onCreated={created} />}

        {mine.length > 0 && (
          <section aria-labelledby="wanted-mine">
            <SectionHeading id="wanted-mine" title={t('sellerTools.wanted.mine')} count={mine.length} />
            <ul className="tool-list">{mine.map((ad) => <WantedAdCard key={ad.id} ad={ad} />)}</ul>
          </section>
        )}

        <section aria-labelledby="wanted-all">
          <SectionHeading id="wanted-all" title={t('sellerTools.wanted.open')} />
          {feed.error && (
            <EmptyState tone="error" title={errorText(t, feed.error)} actions={<button type="button" onClick={() => loadPage(1)}>{t('listings.retry')}</button>} />
          )}
          {!feed.loading && !feed.error && feed.ads.length === 0 && (
            <EmptyState scene="wanted" color="amber" title={t('sellerTools.wanted.empty')} actions={postAction('empty-state-primary')} />
          )}
          <ul className="tool-list">{feed.ads.map((ad) => <WantedAdCard key={ad.id} ad={ad} />)}</ul>
          {feed.loading && <p className="tool-page-lead" role="status">{t('sellerTools.loading')}</p>}
          {!feed.loading && feed.next && (
            <div className="tool-actions"><button type="button" onClick={() => loadPage(feed.next)}>{t('sellerTools.loadMore')}</button></div>
          )}
        </section>
      </div>
    </div>
  );
}
