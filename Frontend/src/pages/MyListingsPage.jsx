import './MyListingsPage.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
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

  return (
    <div className="my-listings-page">
      <div className="my-listings-inner">
        <div className="my-listings-header">
          <div>
            <h1>{t('navigation.myListings')}</h1>
            <p>{t('myListings.subtitle')}</p>
          </div>
          <div className="my-listings-header-links">
            {auctionsOn && <Link to="/orders" className="my-listings-orders">{t('myListings.orders')}</Link>}
            {listings?.length > 0 && <Link to="/my-listings/labels" className="my-listings-labels">{t('expoLabels.open')}</Link>}
            <Link to="/seller-tools" className="my-listings-labels">{t('sellerToolsPage.menuItem')}</Link>
            <Link to="/sell" className="my-listings-new">
              {t('myListings.newListing')}
            </Link>
          </div>
        </div>

        {auctionsOn && canAuction && <AuctionStats />}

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
              <div key={index} className="my-listings-row" aria-hidden="true">
                <div className="my-listings-skeleton-text">
                  <Skeleton style={{ width: '5rem', height: '1rem' }} />
                  <Skeleton style={{ width: '60%', height: '1.25rem' }} />
                  <Skeleton style={{ width: '4rem', height: '1rem' }} />
                </div>
              </div>
            ))}
          </div>
        )}
        {!error && listings && listings.length === 0 && (
          <EmptyState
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
            {listings.map((listing) => (
              <div key={`${listing.category}-${listing.id}`} className="my-listings-row">
                <div>
                  <div className="my-listings-row-heading">
                    <span className="my-listings-category">
                      {t(`myListings.categories.${listing.category}`, { defaultValue: listing.category })}
                    </span>
                    <h2>{listing.title}</h2>
                    {listing.is_hidden && <span className="my-listings-hidden" title={t('myListings.hiddenHint')}>{t('myListings.hidden')}</span>}
                    {listing.species_review && (
                      <span
                        className={`my-listings-species-review my-listings-species-review--${listing.species_review.status}`}
                        title={t(`speciesReview.${listing.species_review.status}Hint`, { name: listing.species_review.name })}
                      >
                        {t(`speciesReview.${listing.species_review.status}Badge`)}
                      </span>
                    )}
                    {['needed', 'pending', 'rejected'].includes(listing.permit_status) && (
                      <span className="my-listings-species-review my-listings-species-review--pending" title={t(`protectedSpecies.status.${listing.permit_status}`)}>
                        {t(`protectedSpecies.badge.${listing.permit_status}`)}
                      </span>
                    )}
                  </div>
                  <p className="my-listings-price">{listing.price == null || listing.price === '' ? '—' : formatMoney(listing.price, 'TWD', i18n.resolvedLanguage)}</p>
                  {listing.clutch_summary && (
                    <p className="my-listings-performance">
                      {t('clutch.available', { available: listing.clutch_summary.available, count: listing.clutch_summary.count })}
                    </p>
                  )}
                  {listing.needs_renewal && (
                    <p className="my-listings-renewal" role="note">
                      {t(listing.status === 'expired' ? 'sellerTools.expiredHint' : 'sellerTools.renewHint')}
                    </p>
                  )}
                  {performance?.byKey[`${listing.category}-${listing.id}`] && (
                    <p className="my-listings-performance">
                      {t('sellerTools.performance', {
                        days: performance.days,
                        views: performance.byKey[`${listing.category}-${listing.id}`].views,
                        saves: performance.byKey[`${listing.category}-${listing.id}`].saves,
                        inquiries: performance.byKey[`${listing.category}-${listing.id}`].inquiries,
                      })}
                    </p>
                  )}
                  {salePriceKey === `${listing.category}-${listing.id}` && (
                    <SalePricePrompt
                      listing={listing}
                      onDone={(saved) => {
                        setSalePriceKey(null);
                        if (saved) setToast({ tone: 'success', message: t('sellerTools.salePrice.saved') });
                      }}
                    />
                  )}
                </div>
                <div className="my-listings-actions">
                  {canAuction && auctionsOn && !listing.clutch_summary && (runningAuctions.has(`${listing.category}-${listing.id}`) ? (
                    <span className="my-listings-auction-running">{t('myListings.auctionRunning')}</span>
                  ) : (
                    <Link to={`/auctions/new?listing=${listing.id}&category=${listing.category}`} className="my-listings-auction">
                      {t('myListings.startAuction')}
                    </Link>
                  ))}
                  {listing.category === 'live_animal' && (
                    <Link to={`/passports/new?listing=${listing.id}`} className="my-listings-auction">
                      {t('passports.makeFromListing')}
                    </Link>
                  )}
                  {listing.needs_renewal && (
                    <button
                      type="button"
                      className="my-listings-renew"
                      onClick={() => handleRenew(listing)}
                      disabled={renewingKey === `${listing.category}-${listing.id}`}
                    >
                      {renewingKey === `${listing.category}-${listing.id}` ? t('sellerTools.renewing') : t('sellerTools.renew')}
                    </button>
                  )}
                  <label className="my-listings-status-picker">
                    <span>{t('myListings.status')}</span>
                    <select
                      value={listing.status || 'available'}
                      disabled={savingStatusKey === `${listing.category}-${listing.id}`}
                      onChange={(event) => handleStatusChange(listing, event.target.value)}
                    >
                      {STATUSES.map((status) => <option key={status} value={status}>{t(`listingStatus.${status}`)}</option>)}
                      {listing.status === 'expired' && <option value="expired" disabled>{t('listingStatus.expired')}</option>}
                    </select>
                  </label>
                  <Link to={`/postinput?edit=${listing.id}&category=${listing.category}`} className="my-listings-edit">
                    {t('myListings.edit')}
                  </Link>
                  <Link to={`/postinput?copy=${listing.id}&category=${listing.category}`} className="my-listings-edit">
                    {t('siteExtras.copyListing.button')}
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleDelete(listing)}
                    disabled={deletingId === listing.id}
                    className="my-listings-delete"
                  >
                    {deletingId === listing.id ? t('myListings.deleting') : t('myListings.delete')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {toast && <Toast message={toast.message} tone={toast.tone} onDismiss={() => setToast(null)} />}
    </div>
  );
}
