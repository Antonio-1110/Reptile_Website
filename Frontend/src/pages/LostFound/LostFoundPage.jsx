import '../Tools/ToolPage.css';
import '../Keeping/Keeping.css';
import './LostFound.css';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { isLoggedIn } from '../../api/authApi';
import { getLostFoundPage, getLostFoundWatches, getMyLostFound, setLostFoundWatches } from '../../api/keeperToolsApi';
import { SpeciesTile } from '../../components/art/ReptileArt';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import SectionHeading from '../../components/ui/SectionHeading';
import { LOCATIONS, getLocationKey, getLocationLabel } from '../../constants/locations';
import usePageMeta from '../../hooks/usePageMeta';
import { formatDate } from '../../utils/auctionFormat';
import { errorText, toErrorState } from '../../utils/errorState';
import LostFoundForm from './LostFoundForm';

const isoToDate = (iso) => new Date(`${iso}T00:00:00`);

export function LostFoundCard({ post }) {
  const { t, i18n } = useTranslation();
  const tone = post.kind === 'lost' ? 'clay' : 'teal';
  return (
    <li className="tool-card lost-found-card" data-tone={tone}>
      <div className="lost-found-picture">
        {post.photo ? <img src={post.photo} alt="" loading="lazy" /> : <SpeciesTile name={post.speciesName} />}
      </div>
      <div className="lost-found-body">
        <span className="tool-badge" data-tone={tone}>{t(`lostFound.kind.${post.kind}`)}</span>
        <h3><Link className="tool-card-link" to={`/lost-found/${post.id}`}>{post.animal}</Link></h3>
        <div className="tool-meta">
          <span>{getLocationLabel(t, getLocationKey(post.city) || post.city)}{post.area ? ` · ${post.area}` : ''}</span>
          <span>{formatDate(isoToDate(post.happenedOn), i18n.resolvedLanguage)}</span>
        </div>
        {(post.status !== 'open' || post.isMine) && (
          <div className="lost-found-badges">
            {post.status !== 'open' && <span className="tool-badge" data-tone="moss">{t(`lostFound.status.${post.status}`)}</span>}
            {post.isMine && <span className="tool-badge">{t('lostFound.replies', { count: post.replyCount })}</span>}
          </div>
        )}
      </div>
    </li>
  );
}

function WatchPanel() {
  const { t } = useTranslation();
  const [cities, setCities] = useState(null);
  const [choice, setChoice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { getLostFoundWatches().then((data) => setCities(data.cities)).catch(() => setCities([])); }, []);
  if (cities === null) return null;

  const save = async (next) => {
    setError('');
    try {
      setCities((await setLostFoundWatches(next)).cities);
    } catch (caught) {
      setError(caught.message);
    }
  };

  return (
    <section className="tool-card tool-tint" data-tone="amber" aria-labelledby="lost-found-watch">
      <h2 id="lost-found-watch">{t('lostFound.watchTitle')}</h2>
      <p>{t('lostFound.watchHint')}</p>
      {cities.length > 0 && (
        <ul className="lost-found-watching">
          {cities.map((code) => (
            <li key={code}>
              {getLocationLabel(t, getLocationKey(code))}
              <button type="button" onClick={() => save(cities.filter((item) => item !== code))} aria-label={t('lostFound.stopWatching', { city: getLocationLabel(t, getLocationKey(code)) })}>×</button>
            </li>
          ))}
        </ul>
      )}
      <form className="lost-found-watch-form" onSubmit={(event) => { event.preventDefault(); if (choice) save([...cities, choice]); setChoice(''); }}>
        <select aria-label={t('lostFound.city')} value={choice} onChange={(event) => setChoice(event.target.value)}>
            <option value="">{t('lostFound.chooseCity')}</option>
            {LOCATIONS.filter(({ code }) => code !== 'OTH' && !cities.includes(code)).map(({ key, code }) => <option key={code} value={code}>{getLocationLabel(t, key)}</option>)}
          </select>
        <button type="submit" disabled={!choice}>{t('lostFound.watch')}</button>
      </form>
      {error && <p className="tool-error" role="alert">{error}</p>}
    </section>
  );
}

// Lost and found: escaped and found reptiles by city. No addresses or contact details on the page;
// helpers reply privately and the poster chooses whom to swap details with.
export default function LostFoundPage() {
  const { t } = useTranslation();
  usePageMeta(t('lostFound.title'), t('lostFound.lead'));
  const location = useLocation();
  const signedIn = isLoggedIn();
  const [filters, setFilters] = useState({ kind: '', city: '' });
  const [feed, setFeed] = useState({ posts: [], next: 1, loading: true, error: null });
  const [mine, setMine] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [posted, setPosted] = useState(false);

  const loadPage = useCallback((page) => {
    setFeed((current) => ({ ...current, loading: true, error: null }));
    getLostFoundPage({ page, ...filters })
      .then((payload) => setFeed((current) => ({
        posts: page === 1 ? payload.results : [...current.posts, ...payload.results],
        next: payload.next ? page + 1 : null,
        loading: false,
        error: null,
      })))
      .catch((error) => setFeed((current) => ({ ...current, loading: false, error: toErrorState(error, 'lostFound.loadError') })));
  }, [filters]);

  useEffect(() => { loadPage(1); }, [loadPage]);
  useEffect(() => { if (signedIn) getMyLostFound().then(setMine).catch(() => {}); }, [signedIn]);

  const created = (post) => {
    setMine((current) => [post, ...current]);
    setShowForm(false);
    setPosted(true);
    loadPage(1);
  };

  const signInPath = `/signin?next=${encodeURIComponent(location.pathname)}`;
  const postAction = (className) => (signedIn
    ? <button type="button" className={className} onClick={() => setShowForm((open) => !open)} aria-expanded={showForm}>{t('lostFound.postAction')}</button>
    : <Link className={className} to={signInPath}>{t('lostFound.signInToPost')}</Link>);

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero title={t('lostFound.title')} lead={t('lostFound.lead')} scene="wanted" tone="clay" actions={postAction()} />
        {posted && <p className="tool-success" role="status">{t('lostFound.posted')}</p>}
        {showForm && <LostFoundForm onCreated={created} />}

        <div className="tool-split">
          <div className="tool-stack">
            {mine.length > 0 && (
              <section aria-labelledby="lost-found-mine">
                <SectionHeading id="lost-found-mine" title={t('lostFound.mine')} count={mine.length} />
                <ul className="tool-list">{mine.map((post) => <LostFoundCard key={post.id} post={post} />)}</ul>
              </section>
            )}
            <section aria-labelledby="lost-found-all">
              <SectionHeading id="lost-found-all" title={t('lostFound.open')} />
              <div className="lost-found-filters">
                <div className="quiz-options" role="group" aria-label={t('lostFound.kindLabel')}>
                  {['', 'lost', 'found'].map((kind) => (
                    <button key={kind || 'all'} type="button" className={`quiz-option${filters.kind === kind ? ' is-chosen' : ''}`} aria-pressed={filters.kind === kind} onClick={() => setFilters((current) => ({ ...current, kind }))}>
                      {kind ? t(`lostFound.kind.${kind}`) : t('lostFound.all')}
                    </button>
                  ))}
                </div>
                <select aria-label={t('lostFound.city')} value={filters.city} onChange={(event) => setFilters((current) => ({ ...current, city: event.target.value }))}>
                    <option value="">{t('lostFound.allCities')}</option>
                    {LOCATIONS.map(({ key, code }) => <option key={code} value={code}>{getLocationLabel(t, key)}</option>)}
                  </select>
              </div>
              {feed.error && <EmptyState tone="error" title={errorText(t, feed.error)} actions={<button type="button" onClick={() => loadPage(1)}>{t('listings.retry')}</button>} />}
              {!feed.loading && !feed.error && feed.posts.length === 0 && (
                <EmptyState scene="wanted" color="clay" title={t('lostFound.empty')} actions={postAction('empty-state-primary')}>{t('lostFound.emptyHint')}</EmptyState>
              )}
              <ul className="tool-list">{feed.posts.map((post) => <LostFoundCard key={post.id} post={post} />)}</ul>
              {feed.loading && <p className="tool-page-lead" role="status">{t('sellerTools.loading')}</p>}
              {!feed.loading && feed.next && <div className="tool-actions"><button type="button" onClick={() => loadPage(feed.next)}>{t('sellerTools.loadMore')}</button></div>}
            </section>
          </div>
          <aside className="tool-stack">
            {signedIn ? <WatchPanel /> : (
              <section className="tool-card tool-tint" data-tone="amber">
                <h2>{t('lostFound.watchTitle')}</h2>
                <p>{t('lostFound.watchHint')}</p>
                <div className="tool-actions"><Link to={signInPath}>{t('lostFound.signInToWatch')}</Link></div>
              </section>
            )}
            <section className="tool-card">
              <h2>{t('lostFound.tipsTitle')}</h2>
              <ul className="lost-found-tips">
                {['tip1', 'tip2', 'tip3', 'tip4'].map((tip) => <li key={tip}>{t(`lostFound.tips.${tip}`)}</li>)}
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
