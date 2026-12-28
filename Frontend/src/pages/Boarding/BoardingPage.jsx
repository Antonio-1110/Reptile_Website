import '../Tools/ToolPage.css';
import '../Keeping/Keeping.css';
import '../LostFound/LostFound.css';
import './Boarding.css';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useSearchParams } from 'react-router';
import { isLoggedIn } from '../../api/authApi';
import { getBoardingOffers, getMyBoardingOffer } from '../../api/keeperToolsApi';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import { LOCATIONS, getLocationLabel } from '../../constants/locations';
import usePageMeta from '../../hooks/usePageMeta';
import { errorText, toErrorState } from '../../utils/errorState';
import BoardingOfferForm from './BoardingOfferForm';
import BoardingRequests from './BoardingRequests';
import { GroupBadges } from './BoardingBits';
import { ANIMAL_GROUPS, cityLabel } from './boarding';

export function BoardingCard({ offer }) {
  const { t } = useTranslation();
  return (
    <li className="tool-card boarding-card">
      <h3><Link className="tool-card-link" to={`/boarding/${offer.id}`}>@{offer.sitter}</Link></h3>
      <div className="tool-meta">
        <span>{cityLabel(t, offer.city, offer.area)}</span>
        <span>{t(`boarding.careAt.${offer.careAt}`)}</span>
      </div>
      <GroupBadges groups={offer.animalGroups} />
      <div className="tool-meta">
        {offer.priceNote && <span>{offer.priceNote}</span>}
        <span>{t('boarding.upTo', { count: offer.maxAnimals })}</span>
        {offer.stays > 0 && <span>{t('boarding.stays', { count: offer.stays })}</span>}
      </div>
    </li>
  );
}

function FindSitter() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState({ city: '', group: '' });
  const [feed, setFeed] = useState({ offers: [], next: 1, loading: true, error: null });

  const loadPage = useCallback((page) => {
    setFeed((current) => ({ ...current, loading: true, error: null }));
    getBoardingOffers({ page, ...filters })
      .then((payload) => setFeed((current) => ({
        offers: page === 1 ? payload.results : [...current.offers, ...payload.results],
        next: payload.next ? page + 1 : null,
        loading: false,
        error: null,
      })))
      .catch((error) => setFeed((current) => ({ ...current, loading: false, error: toErrorState(error, 'boarding.loadError') })));
  }, [filters]);

  useEffect(() => { loadPage(1); }, [loadPage]);
  const set = (name) => (event) => setFilters((current) => ({ ...current, [name]: event.target.value }));

  return (
    <section aria-label={t('boarding.tabs.find')}>
      <div className="lost-found-filters boarding-filters">
        <select aria-label={t('lostFound.city')} value={filters.city} onChange={set('city')}>
          <option value="">{t('lostFound.allCities')}</option>
          {LOCATIONS.map(({ key, code }) => <option key={code} value={code}>{getLocationLabel(t, key)}</option>)}
        </select>
        <select aria-label={t('boarding.groupsLabel')} value={filters.group} onChange={set('group')}>
          <option value="">{t('boarding.anyAnimal')}</option>
          {ANIMAL_GROUPS.map((group) => <option key={group} value={group}>{t(`boarding.groups.${group}`)}</option>)}
        </select>
      </div>
      {feed.error && <EmptyState tone="error" title={errorText(t, feed.error)} actions={<button type="button" onClick={() => loadPage(1)}>{t('listings.retry')}</button>} />}
      {!feed.loading && !feed.error && feed.offers.length === 0 && (
        <EmptyState scene="tools" color="teal" title={t('boarding.empty')} actions={<Link className="empty-state-primary" to="/boarding?tab=offer">{t('boarding.offerAction')}</Link>}>{t('boarding.emptyHint')}</EmptyState>
      )}
      <ul className="tool-list">{feed.offers.map((offer) => <BoardingCard key={offer.id} offer={offer} />)}</ul>
      {feed.loading && <p className="tool-meta" role="status">{t('sellerTools.loading')}</p>}
      {!feed.loading && feed.next && <div className="tool-actions"><button type="button" onClick={() => loadPage(feed.next)}>{t('sellerTools.loadMore')}</button></div>}
    </section>
  );
}

function MyOffer() {
  const { t } = useTranslation();
  const [offer, setOffer] = useState(undefined);
  useEffect(() => { getMyBoardingOffer().then(setOffer).catch(() => setOffer(null)); }, []);
  if (offer === undefined) return <p className="tool-meta" role="status">{t('sellerTools.loading')}</p>;
  return (
    <div className="tool-split">
      <BoardingOfferForm offer={offer} onSaved={setOffer} />
      <aside className="tool-stack">
        {offer && (
          <section className="tool-card">
            <h2>{t('boarding.preview')}</h2>
            <ul className="tool-list boarding-preview"><BoardingCard offer={offer} /></ul>
          </section>
        )}
        <section className="tool-card tool-tint" data-tone="teal">
          <h2>{t('boarding.howTitle')}</h2>
          <ol className="lost-found-tips">
            {['how1', 'how2', 'how3'].map((step) => <li key={step}>{t(`boarding.how.${step}`)}</li>)}
          </ol>
        </section>
      </aside>
    </div>
  );
}

const TABS = ['find', 'offer', 'requests'];

// Boarding (寄養): keepers who look after other keepers' reptiles while they travel. Offers show the
// city and district only; contact details are swapped once a sitter accepts a request.
export default function BoardingPage() {
  const { t } = useTranslation();
  usePageMeta(t('boarding.title'), t('boarding.lead'));
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const signedIn = isLoggedIn();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'find';

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero title={t('boarding.title')} lead={t('boarding.lead')} scene="tools" tone="teal" />
        <div className="boarding-tabs" role="tablist" aria-label={t('boarding.title')}>
          {TABS.map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              className={`quiz-option${tab === name ? ' is-chosen' : ''}`}
              onClick={() => setParams(name === 'find' ? {} : { tab: name })}
            >
              {t(`boarding.tabs.${name}`)}
            </button>
          ))}
        </div>
        {tab === 'find' && <FindSitter />}
        {tab !== 'find' && !signedIn && (
          <EmptyState scene="tools" color="teal" title={t('boarding.signInTitle')} actions={<Link className="empty-state-primary" to={`/signin?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`}>{t('boarding.signIn')}</Link>} />
        )}
        {tab === 'offer' && signedIn && <MyOffer />}
        {tab === 'requests' && signedIn && <BoardingRequests />}
      </div>
    </div>
  );
}
