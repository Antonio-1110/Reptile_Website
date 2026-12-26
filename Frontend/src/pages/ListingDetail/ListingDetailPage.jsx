import './ListingDetailPage.css';
import { useEffect, useRef, useState } from 'react';
import useListingTranslation from './useListingTranslation';
import AuctionHistoryCard from './components/AuctionHistoryCard';
import BidPanel from './components/BidPanel';
import BuyNowPanel from './components/BuyNowPanel';
import ClutchAnimals from './components/ClutchAnimals';
import ContactSellerPanel from './components/ContactSellerPanel';
import MessageOnLineButton from './components/MessageOnLineButton';
import HeroPhoto from './components/HeroPhoto';
import ImageLightbox from './components/ImageLightbox';
import ListingQuestions from './components/ListingQuestions';
import MakeOfferPanel from './components/MakeOfferPanel';
import ExpoPickupSection from './components/ExpoPickupSection';
import RepeatOrderPanel from './components/RepeatOrderPanel';
import SetupCost from '../../components/keeping/SetupCost';
import { getExpoPickups } from '../../api/keeperToolsApi';
import SafetyTips from '../../components/trust/SafetyTips';
import OrderPanel from './components/OrderPanel';
import SimilarListings from './components/SimilarListings';
import useListingAuction from './useListingAuction';
import useStickyOffsets from './useStickyOffsets';
import AuctionCountdown from '../../components/auctions/AuctionCountdown';
import BackLink from '../../components/ui/BackLink';
import EmptyState from '../../components/ui/EmptyState';
import Skeleton from '../../components/ui/Skeleton';
import Toast from '../../components/ui/Toast';
import FavoriteButton from '../../components/listings/FavoriteButton';
import ShareToLineButton from '../../components/listings/ShareToLineButton';
import ShareImageButton from '../../components/listings/ShareImageButton';
import CompareButton from '../../components/listings/CompareButton';
import { getListing, getSexKey, isLoggedIn, reportListing, sellerPagePath } from '../../api/listingsApi';
import ReportDialog from '../../components/trust/ReportDialog';
import { getLocationLabel } from '../../constants/locations';
import { getSpeciesLabel } from '../../constants/species';
import useNow from '../../hooks/useNow';
import useGeneNames from '../../hooks/useGeneNames';
import usePageMeta from '../../hooks/usePageMeta';
import { formatMoney, getHeadlinePrice } from '../../utils/auctionFormat';
import { errorText } from '../../utils/errorState';
import { marketplaceReturnUrl } from '../../utils/marketplaceReturn';
import { Link } from 'react-router';
import { SpeciesTile } from '../../components/art/ReptileArt';
import SceneArt from '../../components/art/SceneArt';
import { speciesTone } from '../../components/art/speciesArt';
import { rememberViewed } from '../../utils/recentlyViewed';
import useFeature from '../../hooks/useFeature';
import { FlagIcon, StarIcon } from '../../components/ui/Icons';

// The one page for a listing (an animal at /posts/:id, equipment at /equipment/:id), whether it's for
// sale at a fixed price or being auctioned. While an auction runs (or has ended in a sale) the summary
// panel shows the auction, including "Buy now" when the seller offers a buy-now price. Contact details
// are only ever shown to the two sides of a paid sale.
export default function ListingDetailPage({ listingId, category = 'live_animal' }) {
  const { t, i18n } = useListingTranslation(category);
  const geneText = useGeneNames();
  const auctionsOn = useFeature('auctions');
  const language = i18n.resolvedLanguage;
  const now = useNow();
  const [listing, setListing] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [selectedImage, setSelectedImage] = useState(null);
  const [reported, setReported] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [expandedImage, setExpandedImage] = useState(null);
  const [pickups, setPickups] = useState([]);
  const [pickupsVersion, setPickupsVersion] = useState(0);
  const toastTimerRef = useRef(null);
  const isEquipment = category === 'equipment';
  const auctionState = useListingAuction(listingId, now, category);
  const { auction, bids, phase, order } = auctionState;
  const pageRef = useRef(null);
  const sideRef = useRef(null);
  useStickyOffsets(pageRef, sideRef, listing !== null && auctionState.loaded);
  usePageMeta(listing?.title, listing?.description);

  const showToast = (message, tone = 'success') => {
    clearTimeout(toastTimerRef.current);
    setToast({ message, tone });
    toastTimerRef.current = setTimeout(() => setToast(null), 6000);
  };

  useEffect(() => () => clearTimeout(toastTimerRef.current), []);

  useEffect(() => {
    getListing(listingId, category).then((loadedListing) => {
      setListing(loadedListing);
      rememberViewed(loadedListing, category);
      setSelectedImage(loadedListing.image);
    }).catch((error) => setLoadError(error.status === 404 ? 'notFound' : 'failed'));
  }, [listingId, category, loadAttempt]);

  // Expos the seller is bringing this to: buyers can reserve it to collect there.
  useEffect(() => {
    let active = true;
    getExpoPickups({ listingType: category, listingId })
      .then((rows) => active && setPickups(rows))
      .catch(() => active && setPickups([]));
    return () => { active = false; };
  }, [listingId, category, pickupsVersion]);

  const retryLoad = () => {
    setLoadError(null);
    setLoadAttempt((attempt) => attempt + 1);
  };

  if (loadError) {
    // A 404 means the listing is gone for good; anything else (offline, server error) may pass.
    const notFound = loadError === 'notFound';
    return (
      <div className="listing-detail-missing">
        <div className="listing-detail-missing-inner">
          <EmptyState
            tone={notFound ? 'empty' : 'error'}
            art="chameleon"
            title={notFound ? t('listingDetail.notFound') : t('listingDetail.loadError')}
            actions={(
              <>
                {!notFound && <button type="button" className="empty-state-primary" onClick={retryLoad}>{t('listings.retry')}</button>}
                <Link to="/marketplace">{t('navigation.backToMarketplace')}</Link>
              </>
            )}
          >
            {notFound ? t('listingDetail.notFoundBody') : t('listingDetail.loadErrorBody')}
          </EmptyState>
        </div>
      </div>
    );
  }
  if (listing === null || !auctionState.loaded) {
    return (
      <div className="listing-detail-page">
        <div className="listing-detail-inner">
          <p className="sr-only" role="status">{t('listingDetail.loading')}</p>
          <div className="listing-detail-layout" aria-hidden="true">
            <section className="listing-detail-gallery">
              <Skeleton className="listing-detail-skeleton-hero" />
            </section>
            <aside className="listing-detail-summary listing-detail-skeleton-summary">
              <Skeleton style={{ width: '30%', height: '1rem' }} />
              <Skeleton style={{ width: '85%', height: '2rem' }} />
              <Skeleton style={{ width: '50%', height: '1rem' }} />
              <Skeleton style={{ width: '40%', height: '2.25rem' }} />
              <Skeleton style={{ width: '100%', height: '3rem' }} />
            </aside>
          </div>
        </div>
      </div>
    );
  }

  const handleReportListing = () => {
    if (!isLoggedIn()) {
      showToast(t('listingDetail.toasts.loginToReport'), 'error');
      return;
    }
    setReportOpen(true);
  };

  // Errors stay in the dialog (it rethrows them); success closes it and thanks the reporter.
  const submitReport = async (report) => {
    setReportLoading(true);
    try {
      await reportListing(listingId, category, report);
      setReported(true);
      setReportOpen(false);
      showToast(t('listingDetail.toasts.reportThanks'));
    } finally {
      setReportLoading(false);
    }
  };

  const isRunning = phase === 'live' || phase === 'upcoming';
  const soldInAuction = Boolean(auction) && phase === 'ended' && (auction.bidCount > 0 || Boolean(auction.soldVia))
    && !auction.saleFellThrough;
  // An auction that ended without a sale (or whose sale fell through) leaves the listing simply for sale again.
  // With auctions switched off, a running one is hidden (nobody can bid); a sale it made still shows.
  const showAuction = Boolean(auction) && ((isRunning && auctionsOn) || soldInAuction);
  const endedWithoutSale = Boolean(auction) && phase === 'ended' && !soldInAuction;
  const money = (amount) => formatMoney(amount, auction?.currency || 'TWD', language);
  const hasPrice = !listing.isRehoming && listing.price != null && listing.price !== '';
  const isClutch = !isEquipment && listing.clutch.length > 0;
  const headline = showAuction && getHeadlinePrice(auction, phase);

  const orMissing = (value, format) => (value == null || value === '' ? t('listingDetail.notProvided') : format(value));
  const equipmentType = isEquipment && t(`createListing.equipment.types.${listing.equipmentCategory}`);
  const equipmentCondition = isEquipment && t(`createListing.equipment.conditions.${listing.condition}`);
  const facts = [
    // No "Seller" here: the seller box right above already names them, with their rating.
    [t('filters.location'), getLocationLabel(t, listing.location)],
    ...(isEquipment ? [
      [t('createListing.equipment.type'), equipmentType],
      [t('createListing.equipment.condition'), equipmentCondition],
    ] : [
      [t('listingDetail.age'), orMissing(listing.ageYears, (value) => t('listingDetail.ageValue', { value }))],
      // A clutch's sexes are in its table of animals.
      isClutch
        ? [t('clutch.clutchFact'), t('clutch.clutchFactValue', { count: listing.clutch.length })]
        : [t('listingDetail.sex'), t(`createListing.sex.${getSexKey(listing.sex)}`)],
      [t('listingDetail.size'), orMissing(listing.size, (value) => t('listingDetail.sizeValue', { value }))],
      [t('listingDetail.weight'), orMissing(listing.weight, (value) => t('listingDetail.weightValue', { value }))],
      ...(listing.isRehoming && listing.rehomingReason ? [[t('rehoming.reasonLabel'), t(`rehoming.reasons.${listing.rehomingReason}`)]] : []),
    ]),
    [t('listingDetail.shipping'), listing.shippingMethods.length
      ? listing.shippingMethods.map((method) => t(`createListing.shipping.${method}`)).join(t('listingDetail.listSeparator'))
      : t('listingDetail.notProvided')],
    [t('listingDetail.posted'), listing.postedDays === 0 ? t('listingDetail.postedToday') : t('listingDetail.postedValue', { count: listing.postedDays })],
  ];

  return (
    <div ref={pageRef} className="listing-detail-page">
      <div className="listing-detail-inner">
        <div className="listing-detail-topbar">
          <BackLink to={showAuction ? '/auctions' : marketplaceReturnUrl(category)}>
            {showAuction ? t('auctions.detail.back') : t('listingDetail.back')}
          </BackLink>
        </div>

        <div className="listing-detail-layout">
          <section className="listing-detail-gallery">
            {selectedImage ? (
              <HeroPhoto src={selectedImage} alt={listing.title} onExpand={() => setExpandedImage(selectedImage)} />
            ) : (
              <div className="listing-detail-hero-frame">
                {isEquipment
                  ? <div className="listing-detail-hero-empty listing-detail-hero-empty--equipment" data-tone="amber" aria-hidden="true"><SceneArt scene="shop" /></div>
                  : <SpeciesTile name={listing.species} className="listing-detail-hero-empty" />}
              </div>
            )}

            {listing.gallery.length > 1 && (
              <div className="listing-detail-thumbnails">
                {listing.gallery.map((image, index) => (
                  <button
                    key={image}
                    type="button"
                    onClick={() => setSelectedImage(image)}
                    className={`listing-detail-thumbnail${selectedImage === image ? ' is-selected' : ''}`}
                  >
                    <img src={image} alt={`${listing.title} ${index + 1}`} />
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* What you need to decide and act, beside the photos: it follows the reader down the page. */}
          <aside ref={sideRef} className="listing-detail-summary">
            <div className="listing-detail-head" data-tone={isEquipment ? 'amber' : speciesTone(listing.species)}>
              <div className="listing-detail-summary-top">
                <span className={`listing-detail-kicker${showAuction ? ' listing-detail-kicker--auction' : ` listing-detail-kicker--${listing.status}`}`}>
                  {showAuction ? t('auctions.detail.kicker') : t(
                    listing.isRehoming && listing.status === 'available' ? 'rehoming.upForAdoption'
                      : listing.isRehoming && listing.status === 'sold' ? 'rehoming.adopted'
                        : listing.status === 'available' ? 'listingDetail.forSale' : `listingStatus.${listing.status}`,
                  )}
                </span>
                <FavoriteButton listingId={listingId} category={category} initial={listing.isFavorite} />
              </div>
              <h1 className="listing-detail-title">{listing.title}</h1>
              <div className="listing-detail-subtitle">
                {isEquipment ? (
                  <>{equipmentType} · {equipmentCondition}</>
                ) : (
                  <>
                    {listing.speciesId
                      ? <Link to={`/species/${listing.speciesId}`} className="listing-detail-species-link">{getSpeciesLabel(t, listing.species)}</Link>
                      : getSpeciesLabel(t, listing.species)}
                    {listing.lifeStage && <> · {t(`createListing.lifeStages.${listing.lifeStage}`)}</>}
                  </>
                )}
              </div>
              {listing.genes.length > 0 && (
                <div className="listing-detail-genes">
                  {listing.genes.map((gene) => <span key={gene} className="listing-detail-gene">{geneText(gene)}</span>)}
                </div>
              )}
            </div>

            {listing.isHidden && <p className="listing-detail-alert" role="status">{t('listingDetail.hiddenNotice')}</p>}
            {listing.speciesReview && (
              <p className="listing-detail-alert" role="status">
                {listing.speciesReview.status === 'rejected'
                  ? t('speciesReview.rejectedNotice', { name: listing.speciesReview.name })
                  : t('speciesReview.pendingNotice', { name: listing.speciesReview.name })}
                {listing.speciesReview.status === 'rejected' && listing.speciesReview.note && <> {t('speciesReview.reason', { note: listing.speciesReview.note })}</>}
              </p>
            )}
            {listing.isOwn && ['needed', 'pending', 'rejected'].includes(listing.permitStatus) && (
              <p className="listing-detail-alert" role="status">
                {t(`protectedSpecies.status.${listing.permitStatus}`)}
                {listing.permitStatus === 'rejected' && listing.permitNote && <> {t('speciesReview.reason', { note: listing.permitNote })}</>}
              </p>
            )}
            {auctionState.error && (
              <p className="listing-detail-alert" role="alert">
                {errorText(t, auctionState.error)}{' '}
                <button type="button" className="listing-detail-retry" onClick={auctionState.refresh}>{t('listings.retry')}</button>
              </p>
            )}

            {showAuction ? (
              <>
                <div className="listing-detail-bid-price">
                  <div>
                    <span>{t(headline.labelKey)}</span>
                    <strong>{money(headline.amount)}</strong>
                  </div>
                  <AuctionCountdown auction={auction} now={now} size="large" />
                </div>

                <dl className="listing-detail-stats">
                  <div>
                    <dt>{t('auctions.detail.bids')}</dt>
                    <dd>{auction.bidCount}</dd>
                  </div>
                  {isRunning && (
                    <div>
                      <dt>{t('auctions.detail.nextBid')}</dt>
                      <dd>{money(auction.minimumNextBid)}</dd>
                    </div>
                  )}
                  <div>
                    <dt>{t('auctions.detail.facts.deposit')}</dt>
                    <dd>{auction.paymentMode === 'direct' ? t('directAuctions.noDeposit') : money(auction.depositAmount)}</dd>
                  </div>
                </dl>

                {/* After a sale, its buyer and seller follow the order; everyone else sees the result. */}
                {order ? (
                  <OrderPanel order={order} category={category} onChanged={auctionState.refresh} onToast={showToast} />
                ) : (
                  <BidPanel
                    auction={auction}
                    phase={phase}
                    topBid={bids.results[0]}
                    hasOwnBid={bids.results.some((bid) => bid.isMine)}
                    onChanged={auctionState.refresh}
                    showToast={showToast}
                    category={category}
                  />
                )}

                {isRunning && auction.buyNowAvailable && !auction.isSeller && (
                  <BuyNowPanel auction={auction} category={category} onChanged={auctionState.refresh} onToast={showToast} />
                )}
              </>
            ) : (
              <>
                {hasPrice && (
                  <div className="listing-detail-price">
                    {isClutch ? t('clutch.fromPrice', { price: money(listing.price) }) : money(listing.price)}
                  </div>
                )}
                {hasPrice && listing.priceWas && !isClutch && (
                  <p className="listing-detail-price-was">
                    {t('priceDrop.badge')} <s>{t('priceDrop.was', { price: money(listing.priceWas) })}</s>
                  </p>
                )}
                {isClutch && (
                  <p className="listing-detail-note">
                    {t('clutch.available', { available: listing.clutchSummary.available, count: listing.clutchSummary.count })}
                  </p>
                )}
                {listing.isRehoming && (
                  <>
                    <div className="listing-detail-price">{t('rehoming.free')}</div>
                    {listing.status !== 'sold' && <p className="listing-detail-note">{t('rehoming.detailNote')}</p>}
                  </>
                )}
                {endedWithoutSale && (
                  <p className="listing-detail-note">
                    {t(auction.saleFellThrough ? 'listingDetail.saleFellThrough' : 'listingDetail.auctionEndedNoBids')}
                  </p>
                )}
                {listing.status === 'reserved' && <p className="listing-detail-note">{t('listingDetail.reservedNote')}</p>}
                {listing.openToTrades && listing.status !== 'sold' && (
                  <p className="listing-detail-note listing-detail-trades">
                    <strong>{t('deals.trades.badge')}</strong>
                    {listing.tradeWants && <> {t('deals.trades.sellerWants', { wants: listing.tradeWants })}</>}
                  </p>
                )}
                {listing.status === 'sold' || listing.status === 'expired'
                  ? <p className="listing-detail-note">{t(listing.status !== 'sold' ? 'sellerTools.expiredNote' : listing.isRehoming ? 'rehoming.adoptedNote' : 'listingDetail.soldNote')}</p>
                  : listing.sellerAway && !listing.isOwn ? (
                    <p className="listing-detail-note listing-detail-away" role="status">
                      {listing.sellerAway.until
                        ? t('awayMode.listingNoteUntil', { date: new Date(`${listing.sellerAway.until}T00:00:00`).toLocaleDateString(language) })
                        : t('awayMode.listingNote')}
                      {listing.sellerAway.message && <> {t('awayMode.messageQuote', { message: listing.sellerAway.message })}</>}
                    </p>
                  ) : (
                    <>
                      <ContactSellerPanel listingId={listingId} category={category} onToast={showToast} />
                      {/* Offers are for priced sales; a rehoming is free and the seller picks an adopter from inquiries. */}
                      {!listing.isOwn && !listing.isRehoming && listing.status === 'available' && (
                        <MakeOfferPanel listing={listing} category={category} onToast={showToast} pickupExpos={pickups.map((pickup) => pickup.expo)} />
                      )}
                      {listing.sellerLineChat && <MessageOnLineButton listingId={listingId} category={category} />}
                      {!listing.isOwn && <SafetyTips />}
                    </>
                  )}
              </>
            )}

            {!isEquipment && listing.speciesTrade && (
              <p className="listing-detail-note listing-detail-trade">
                {listing.speciesTrade.rule === 'permit' && listing.permitStatus === 'approved' && <>{t('protectedSpecies.checkedBadge')} </>}
                {listing.speciesTrade.cites && t('protectedSpecies.citesNote', { appendix: listing.speciesTrade.cites })}
              </p>
            )}

            <div className="listing-detail-seller">
              <span className="listing-detail-seller-avatar" data-tone="moss" aria-hidden="true">{(listing.seller || '?').slice(0, 1).toUpperCase()}</span>
              <div className="listing-detail-seller-text">
                <strong>{listing.seller}</strong>
                {/* The seller's rating (not the listing's), worded like their page so the two always agree. */}
                <Link to={sellerPagePath(listing.sellerId)} className="listing-detail-rating" title={t('listingDetail.sellerRating')}>
                  {listing.reviewCount > 0
                    ? <><StarIcon /> {t('sellerProfile.rating', { rating: listing.rating.toFixed(1), count: listing.reviewCount })}</>
                    : t('sellerProfile.noReviews')}
                </Link>
              </div>
              <Link to={sellerPagePath(listing.sellerId)} className="listing-detail-more-link">
                {t('listingDetail.moreFromSeller')}
              </Link>
            </div>

            <div className="listing-detail-tools">
              {!listing.isHidden && !listing.speciesReview && !['needed', 'pending', 'rejected'].includes(listing.permitStatus) && listing.status !== 'sold' && listing.status !== 'expired' && (
                <>
                  <ShareToLineButton
                    className="listing-detail-share"
                    listing={{ id: listingId, category, title: listing.title, price: hasPrice ? listing.price : null, location: listing.location, isRehoming: listing.isRehoming }}
                  />
                  <ShareImageButton
                    className="listing-detail-share"
                    listing={{
                      id: listingId, category, title: listing.title, price: hasPrice ? listing.price : null, location: listing.location,
                      isRehoming: listing.isRehoming, image: listing.image, genes: listing.genes, sexKey: isEquipment || isClutch ? '' : getSexKey(listing.sex),
                    }}
                  />
                </>
              )}
              {!isEquipment && !listing.isOwn && <CompareButton listingId={Number(listingId)} className="listing-detail-compare" />}
              <button
                type="button"
                onClick={handleReportListing}
                disabled={reportLoading || reported}
                className={`listing-detail-report${reported ? ' is-reported' : ''}`}
              >
                {!reported && <FlagIcon />} {reported ? t('listingDetail.reported') : t('listingDetail.report')}
              </button>
              {reportOpen && (
                <ReportDialog title={t('reportDialog.listingTitle')} onSubmit={submitReport} onClose={() => setReportOpen(false)} />
              )}
            </div>

            <section className="listing-detail-section listing-detail-factbox">
              <h2>{t('listingDetail.quickFacts')}</h2>
              <dl className="listing-detail-facts-list">
                {facts.map(([label, value]) => (
                  <div key={label} className="listing-detail-fact">
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </aside>

          <div className="listing-detail-content">
            {showAuction && (
              <AuctionHistoryCard
                auction={auction}
                bids={bids}
                phase={phase}
                now={now}
                className="listing-detail-section"
              />
            )}

            {isClutch && (
              <ClutchAnimals
                listing={listing}
                onListingChange={setListing}
                className="listing-detail-section"
              />
            )}

            <section className="listing-detail-section listing-detail-about">
              <h2>{t('listingDetail.about')}</h2>
              <p>{listing.description}</p>
              {listing.guideNotes && (
                <div className="listing-detail-care">
                  <h3>{t('listingDetail.care')}</h3>
                  <p>{listing.guideNotes}</p>
                </div>
              )}
            </section>

            <ExpoPickupSection
              listing={listing}
              category={category}
              pickups={pickups}
              onChange={() => setPickupsVersion((version) => version + 1)}
              className="listing-detail-section"
            />

            {isEquipment && listing.equipmentCategory === 'feeders' && !listing.isOwn && !['sold', 'expired'].includes(listing.status) && (
              <RepeatOrderPanel listing={listing} className="listing-detail-section" />
            )}

            {!isEquipment && listing.speciesId && !listing.isRehoming && (
              <SetupCost
                speciesId={listing.speciesId}
                animalPrice={hasPrice && !isClutch ? listing.price : null}
                className="listing-detail-section"
              />
            )}

            {listing.passport && (
              <section className="listing-detail-section listing-detail-passport" data-tone="teal">
                <div>
                  <h2>{t('passports.listingLink')}</h2>
                  <p>
                    <Link to={`/passports/${listing.passport}`}>{t('passports.listingLinkHint')}</Link>
                  </p>
                </div>
                <SceneArt scene="passports" />
              </section>
            )}

            {!listing.isHidden && !listing.speciesReview && (
              <ListingQuestions listing={listing} category={category} className="listing-detail-section" />
            )}
          </div>
        </div>

        <SimilarListings listingId={listingId} category={category} />

        {expandedImage && (
          <ImageLightbox src={expandedImage} alt={listing.title} onClose={() => setExpandedImage(null)} />
        )}
      </div>

      {toast && <Toast message={toast.message} tone={toast.tone} onDismiss={() => setToast(null)} />}
    </div>
  );
}
