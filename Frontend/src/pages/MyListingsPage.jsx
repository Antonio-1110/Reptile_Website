import './Tools/ToolPage.css';
import './MyListingsPage.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SpeciesTile } from '../components/art/ReptileArt';
import PageHero from '../components/ui/PageHero';
import EmptyState from '../components/ui/EmptyState';
import Skeleton from '../components/ui/Skeleton';
import Toast from '../components/ui/Toast';
import { errorText, toErrorState } from '../utils/errorState';
import { deleteListing, getCurrentProfile, getMyListings, isLoggedIn, updateListingStatus } from '../api/listingsApi';
import { getMyAuctions } from '../api/auctionsApi';
import AuctionStats from '../components/auctions/AuctionStats';
import { Link } from 'react-router';
import { formatMoney } from '../utils/auctionFormat';
import useFeature from '../hooks/useFeature';
import { getListingPerformance, renewListing } from '../api/sellerToolsApi';
import SalePricePrompt from './MyListings/SalePricePrompt';

const STATUSES = ['available', 'reserved', 'sold'];

export default function MyListingsPage() {
  const { t, i18n } = useTranslation();
  const auctionsOn = useFeature('auctions');
  const [listings, setListings] = useState(null);
  const [error, setError] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [savingStatusKey, setSavingStatusKey] = useState(null);
  const [toast, setToast] = useState(null);
  // For the auction buttons: whether the account may auction, and which listings have one running.
  // Not critical, so a failure just hides the buttons.
  const [canAuction, setCanAuction] = useState(false);
  const [runningAuctions, setRunningAuctions] = useState(new Set());
  // Views, saves and inquiries per listing ("live_animal-12" → row); null until loaded or if it fails.
  const [performance, setPerformance] = useState(null);
  const [renewingKey, setRenewingKey] = useState(null);
  // The listing just marked sold, asked what it went for.
  const [salePriceKey, setSalePriceKey] = useState(null);

  const loadListings = () => {
    setError(null);
    setListings(null);
    getMyListings()
      .then(setListings)
      .catch((loadError) => setError(toErrorState(loadError, 'myListings.loadError')));
  };

  useEffect(() => {
    loadListings();
    if (!isLoggedIn()) return;
    getListingPerformance().then(setPerformance).catch(() => setPerformance(null));
    getCurrentProfile()
      .then((profile) => {
        setCanAuction(Boolean(profile.can_start_auction));
        if (!profile.can_start_auction) return null;
        return getMyAuctions().then((auctions) => setRunningAuctions(new Set(
          auctions.filter((auction) => auction.status === 'active').map((auction) => `${auction.listing.category}-${auction.listing.id}`),
        )));
      })
      .catch(() => setCanAuction(false));
  }, []);

  const handleRenew = async (listing) => {
    const key = `${listing.category}-${listing.id}`;
    setRenewingKey(key);
    try {
      const renewed = await renewListing(listing.id, listing.category);
      setListings((current) => current.map((item) => (
        item.id === listing.id && item.category === listing.category
          ? { ...item, status: renewed.status, needs_renewal: false }
          : item
      )));
      setToast({ tone: 'success', message: t('sellerTools.renewed', { title: listing.title }) });
    } catch (renewError) {
      setToast({ tone: 'error', message: renewError.message || t('sellerTools.renewError') });
    } finally {
      setRenewingKey(null);
    }
  };

  const handleDelete = async (listing) => {
    if (!window.confirm(t('myListings.confirmDelete', { title: listing.title }))) return;
    setDeletingId(listing.id);
    try {
      await deleteListing(listing.id, listing.category);
      setListings((current) => current.filter((item) => !(item.id === listing.id && item.category === listing.category)));
      setToast({ tone: 'success', message: t('myListings.deleted', { title: listing.title }) });
    } catch (deleteError) {
      setToast({ tone: 'error', message: deleteError.message || t('myListings.deleteError') });
    } finally {
      setDeletingId(null);
    }
  };

  const handleStatusChange = async (listing, status) => {
    const key = `${listing.category}-${listing.id}`;
    setSavingStatusKey(key);
    try {
      const updated = await updateListingStatus(listing.id, listing.category, status);
      // A clutch listing's status and price follow its animals, so take them from the server.
      const changes = updated?.clutch_summary
        ? { status: updated.status, price: updated.price, clutch_summary: updated.clutch_summary }
        : { status };
      setListings((current) => current.map((item) => (
        item.id === listing.id && item.category === listing.category ? { ...item, ...changes } : item
      )));
      setToast({ tone: 'success', message: t('myListings.statusSaved', { title: listing.title, status: t(`listingStatus.${changes.status}`) }) });
      // One sale price can't describe a whole clutch of differently priced animals.
      setSalePriceKey(status === 'sold' && !updated?.clutch_summary ? `${listing.category}-${listing.id}` : null);
    } catch (statusError) {
      setToast({ tone: 'error', message: statusError.message || t('myListings.statusError') });
    } finally {
      setSavingStatusKey(null);
    }
  };

  if (!isLoggedIn()) {
    return (
      <div className="my-listings-signed-out">
        <div className="my-listings-signed-out-inner">
          <h1>{t('myListings.signedOutTitle')}</h1>
          <Link to="/signin?next=/my-listings">{t('auth.signIn')}</Link>
        </div>
      </div>
    );
  }

  const renderListing = (listing) => {
    const key = `${listing.category}-${listing.id}`;
    const stats = performance?.byKey[key];
    const photo = listing.thumbnail || listing.image;
    return (
      <article key={key} className="my-listings-row tool-card">
        <div className="my-listings-summary">
          {photo
            ? <img className="my-listings-media" src={photo} alt="" loading="lazy" />
            : <SpeciesTile name={listing.species || listing.title} className="my-listings-media" />}
          <div className="my-listings-main">
            <h2>{listing.title}</h2>
            <p className="my-listings-price">{listing.price == null || listing.price === '' ? '—' : formatMoney(listing.price, 'TWD', i18n.resolvedLanguage)}</p>
            <div className="my-listings-meta">
              <span>{t(`myListings.categories.${listing.category}`, { defaultValue: listing.category })}</span>
              {listing.clutch_summary && (
                <span>{t('clutch.available', { available: listing.clutch_summary.available, count: listing.clutch_summary.count })}</span>
              )}
              {canAuction && auctionsOn && !listing.clutch_summary && runningAuctions.has(key) && (
                <span className="tool-badge my-listings-auction-running" data-tone="amber">{t('myListings.auctionRunning')}</span>
              )}
              {listing.is_hidden && <span className="tool-badge my-listings-badge--danger" title={t('myListings.hiddenHint')}>{t('myListings.hidden')}</span>}
              {listing.species_review && (
                <span
                  className={`tool-badge ${listing.species_review.status === 'rejected' ? 'my-listings-badge--danger' : 'my-listings-badge--warning'}`}
                  title={t(`speciesReview.${listing.species_review.status}Hint`, { name: listing.species_review.name })}
                >
                  {t(`speciesReview.${listing.species_review.status}Badge`)}
                </span>
              )}
              {['needed', 'pending', 'rejected'].includes(listing.permit_status) && (
                <span className="tool-badge my-listings-badge--warning" title={t(`protectedSpecies.status.${listing.permit_status}`)}>
                  {t(`protectedSpecies.badge.${listing.permit_status}`)}
                </span>
              )}
            </div>
          </div>
        </div>

        {listing.needs_renewal && (
          <div className="my-listings-renewal">
            <p role="note">{t(listing.status === 'expired' ? 'sellerTools.expiredHint' : 'sellerTools.renewHint')}</p>
            <button
              type="button"
              className="tool-primary my-listings-renew"
              onClick={() => handleRenew(listing)}
              disabled={renewingKey === key}
            >
              {renewingKey === key ? t('sellerTools.renewing') : t('sellerTools.renew')}
            </button>
          </div>
        )}
        {stats && (
          <p className="my-listings-performance">
            {t('sellerTools.performance', { days: performance.days, views: stats.views, saves: stats.saves, inquiries: stats.inquiries })}
          </p>
        )}
        {salePriceKey === key && (
          <SalePricePrompt
            listing={listing}
            onDone={(saved) => {
              setSalePriceKey(null);
              if (saved) setToast({ tone: 'success', message: t('sellerTools.salePrice.saved') });
            }}
          />
        )}

        <div className="my-listings-actions">
          <label className="my-listings-status-picker">
            <span>{t('myListings.status')}</span>
            <select
              value={listing.status || 'available'}
              disabled={savingStatusKey === key}
              onChange={(event) => handleStatusChange(listing, event.target.value)}
            >
              {STATUSES.map((status) => <option key={status} value={status}>{t(`listingStatus.${status}`)}</option>)}
              {listing.status === 'expired' && <option value="expired" disabled>{t('listingStatus.expired')}</option>}
            </select>
          </label>
          <Link to={`/postinput?edit=${listing.id}&category=${listing.category}`} className="my-listings-edit">
            {t('myListings.edit')}
          </Link>
        </div>
        <div className="my-listings-more">
          {canAuction && auctionsOn && !listing.clutch_summary && !runningAuctions.has(key) && (
            <Link to={`/auctions/new?listing=${listing.id}&category=${listing.category}`}>{t('myListings.startAuction')}</Link>
          )}
          {listing.category === 'live_animal' && (
            <Link to={`/passports/new?listing=${listing.id}`}>{t('passports.makeFromListing')}</Link>
          )}
          <Link to={`/postinput?copy=${listing.id}&category=${listing.category}`}>{t('siteExtras.copyListing.button')}</Link>
          <button
            type="button"
            onClick={() => handleDelete(listing)}
            disabled={deletingId === listing.id}
            className="my-listings-delete"
          >
            {deletingId === listing.id ? t('myListings.deleting') : t('myListings.delete')}
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="my-listings-page tool-page">
      <div className="tool-page-inner">
        <PageHero
          title={t('navigation.myListings')}
          lead={t('myListings.subtitle')}
          scene="tools"
          tone="moss"
          actions={(
            <>
              <Link to="/sell">{t('myListings.newListing')}</Link>
              {auctionsOn && <Link to="/orders">{t('myListings.orders')}</Link>}
              {listings?.length > 0 && <Link to="/my-listings/labels">{t('expoLabels.open')}</Link>}
              <Link to="/seller-tools">{t('sellerToolsPage.menuItem')}</Link>
            </>
          )}
        />

        {auctionsOn && canAuction && <div className="my-listings-auctions" data-tone="amber"><AuctionStats /></div>}

        {error && (
          <EmptyState
            tone="error"
            title={errorText(t, error)}
            actions={<button type="button" onClick={loadListings}>{t('listings.retry')}</button>}
          />
        )}
        {!error && listings === null && (
          <div className="my-listings-list">
            <p className="sr-only" role="status">{t('myListings.loading')}</p>
            {[0, 1, 2].map((index) => (
              <div key={index} className="my-listings-row tool-card" aria-hidden="true">
                <div className="my-listings-summary">
                  <Skeleton className="my-listings-media" />
                  <div className="my-listings-main">
                    <Skeleton style={{ width: '70%', height: '1.25rem' }} />
                    <Skeleton style={{ width: '6rem', height: '1.5rem' }} />
                    <Skeleton style={{ width: '5rem', height: '1rem' }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        {!error && listings && listings.length === 0 && (
          <EmptyState
            scene="shop"
            title={t('myListings.empty')}
            actions={(
              <>
                <Link to="/sell" className="empty-state-primary">{t('myListings.emptyAction')}</Link>
                <Link to="/marketplace">{t('myListings.browseAction')}</Link>
              </>
            )}
          >
            {t('myListings.emptyBody')}
          </EmptyState>
        )}

        {listings && listings.length > 0 && (
          <div className="my-listings-list">
            {listings.map(renderListing)}
          </div>
        )}
      </div>

      {toast && <Toast message={toast.message} tone={toast.tone} onDismiss={() => setToast(null)} />}
    </div>
  );
}
