import '../Tools/ToolPage.css';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { isLoggedIn } from '../../api/authApi';
import { getMyWanted, getWantedPage } from '../../api/sellerToolsApi';
import { getLocationKey, getLocationLabel } from '../../constants/locations';
import { getSpeciesLabel } from '../../constants/species';
import { formatMoney } from '../../utils/auctionFormat';
import { errorText, toErrorState } from '../../utils/errorState';
import WantedAdForm from './WantedAdForm';

export function WantedAdCard({ ad }) {
  const { t, i18n } = useTranslation();
  return (
    <li className="tool-card">
      <h3><Link to={`/wanted/${ad.id}`}>{ad.title}</Link></h3>
      <div className="tool-meta">
        {ad.speciesName && <span>{getSpeciesLabel(t, ad.speciesName)}</span>}
        {ad.budgetMax != null && <span>{t('sellerTools.wanted.budget', { amount: formatMoney(ad.budgetMax, 'TWD', i18n.resolvedLanguage) })}</span>}
        <span>{getLocationLabel(t, getLocationKey(ad.location) || ad.location)}</span>
        <span>@{ad.buyer}</span>
        {ad.status === 'closed' && <span className="tool-badge">{t('sellerTools.wanted.closed')}</span>}
        {ad.isMine && <span className="tool-badge">{t('sellerTools.wanted.replies', { count: ad.replyCount })}</span>}
        {ad.replied && <span className="tool-badge">{t('sellerTools.wanted.youReplied')}</span>}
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

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <h1>{t('sellerTools.wanted.title')}</h1>
        <p className="tool-page-lead">{t('sellerTools.wanted.lead')}</p>
        <div className="tool-actions">
          {signedIn
            ? <button type="button" className="tool-primary" onClick={() => setShowForm((open) => !open)} aria-expanded={showForm}>{t('sellerTools.wanted.postAction')}</button>
            : <Link to={`/signin?next=${encodeURIComponent(location.pathname)}`}>{t('sellerTools.wanted.signInToPost')}</Link>}
        </div>
        {posted && <p className="tool-success" role="status">{t('sellerTools.wanted.posted')}</p>}
        {showForm && <WantedAdForm onCreated={created} />}

        {mine.length > 0 && (
          <section aria-labelledby="wanted-mine">
            <h2 id="wanted-mine">{t('sellerTools.wanted.mine')}</h2>
            <ul className="tool-list">{mine.map((ad) => <WantedAdCard key={ad.id} ad={ad} />)}</ul>
          </section>
        )}

        <section aria-labelledby="wanted-all">
          <h2 id="wanted-all">{t('sellerTools.wanted.open')}</h2>
          {feed.error && (
            <div className="tool-card">
              <p className="tool-error" role="alert">{errorText(t, feed.error)}</p>
              <div className="tool-actions"><button type="button" onClick={() => loadPage(1)}>{t('listings.retry')}</button></div>
            </div>
          )}
          {!feed.loading && !feed.error && feed.ads.length === 0 && <p className="tool-page-lead">{t('sellerTools.wanted.empty')}</p>}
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
