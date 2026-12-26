import './SellerProfilePage.css';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import BackLink from '../components/ui/BackLink';
import usePageMeta from '../hooks/usePageMeta';
import ListingCard from '../components/listings/ListingCard';
import ListingGrid from '../components/listings/ListingGrid';
import { getListingsPage, getSellerProfile, getSellerProfileByUsername } from '../api/listingsApi';
import { SellerReviewForm, SellerReviewList } from './SellerReviews';
import BuyerReviewsSection from './Deals/BuyerReviewsSection';
import { intlLocale } from '../utils/auctionFormat';
import { errorText, toErrorState } from '../utils/errorState';
import { Link, useLocation, useNavigate } from 'react-router';
import CategorySwitch from '../components/ui/CategorySwitch';
import SellerSafetyActions from '../components/trust/SellerSafetyActions';
import FollowSellerButton from '../components/follow/FollowSellerButton';
import SellerHatchPlans from './Hatches/SellerHatchPlans';
import SectionHeading from '../components/ui/SectionHeading';
import EmptyState from '../components/ui/EmptyState';
import ReptileArt from '../components/art/ReptileArt';
import SceneArt from '../components/art/SceneArt';
import { MARKETPLACE_CATEGORIES, readMarketplaceCategory } from '../utils/marketplaceSearch';
import ShopShareBox from '../components/shop/ShopShareBox';
import BreedingAnimalCard from '../components/shop/BreedingAnimalCard';
import { shopPath } from '../utils/shopLink';
import { StarIcon } from '../components/ui/Icons';

// A seller's public page, which doubles as their shop page: banner, who they are, their badges and
// rating, their story and breeding animals, and their listings. No contact details: buyers reach a
// seller through a listing's "Contact seller". Opened by id (/sellers/12) or by the short link
// (/@name, `username`).
export default function SellerProfilePage({ sellerId = null, username = null }) {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  // In the URL (?category=equipment) so Back and shared links keep the tab.
  const category = readMarketplaceCategory(location.search);
  const [profile, setProfile] = useState(null); // null loading, false not found
  usePageMeta(profile?.displayName, profile?.story || profile?.bio);
  // By username the id is known once the profile has loaded.
  const listingSellerId = sellerId ?? (profile ? profile.id : null);
  const [profileError, setProfileError] = useState(null);
  const [feed, setFeed] = useState({ listings: [], nextPage: 1, loading: true, error: null });
  const [reviewsVersion, setReviewsVersion] = useState(0);

  const loadListings = useCallback((page) => {
    if (listingSellerId === null) return;
    setFeed((current) => ({ ...current, loading: true, error: null }));
    getListingsPage({ seller: listingSellerId, category, page })
      .then(({ results, hasMore }) => setFeed((current) => ({
        listings: page === 1 ? results : [...current.listings, ...results],
        nextPage: hasMore ? page + 1 : null,
        loading: false,
        error: null,
      })))
      .catch((error) => setFeed((current) => ({ ...current, loading: false, error: toErrorState(error, 'listings.loadError') })));
  }, [listingSellerId, category]);

  const loadProfile = useCallback(() => {
    (username ? getSellerProfileByUsername(username) : getSellerProfile(sellerId))
      .then((loaded) => {
        setProfile(loaded);
        // An old username (kept working for a while after a change) moves to the current link.
        if (username && loaded.username.toLowerCase() !== username.toLowerCase()) {
          navigate(`${shopPath(loaded.username)}${location.search}`, { replace: true });
        }
      })
      .catch((error) => (error.status === 404 ? setProfile(false) : setProfileError(toErrorState(error, 'sellerProfile.loadError'))));
    // location.search is read only when redirecting; it mustn't reload the profile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sellerId, username, navigate]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    // Clear the other category's cards so they don't flash under the new tab while it loads.
    setFeed({ listings: [], nextPage: 1, loading: true, error: null });
    loadListings(1);
  }, [loadListings]);

  const changeCategory = (value) => {
    const params = new URLSearchParams(location.search);
    if (value === 'live_animal') params.delete('category');
    else params.set('category', value);
    const query = params.toString();
    navigate(`${location.pathname}${query ? `?${query}` : ''}`, { replace: true });
  };

  if (profileError) {
    return <div className="seller-page"><p role="alert" className="seller-page-error">{errorText(t, profileError)}</p></div>;
  }
  if (profile === null) return <div className="seller-page"><p className="seller-page-status">{t('sellerProfile.loading')}</p></div>;
  if (profile === false) {
    return (
      <div className="seller-page">
        <div className="seller-page-missing">
          <span className="seller-page-missing-art" data-tone="amber" aria-hidden="true"><ReptileArt kind="turtle" /></span>
          <h1>{t('sellerProfile.notFound')}</h1>
          <Link to="/marketplace">{t('navigation.backToMarketplace')}</Link>
        </div>
      </div>
    );
  }

  const since = new Intl.DateTimeFormat(intlLocale(i18n.resolvedLanguage), { year: 'numeric', month: 'long' }).format(profile.memberSince);
  return (
    <div className="seller-page">
      <div className="seller-page-inner">
        <BackLink to="/marketplace">{t('navigation.backToMarketplace')}</BackLink>
        <section className="shop-hero">
          {profile.bannerUrl ? (
            <img className="shop-banner" src={profile.bannerUrl} alt={t('shop.bannerAlt', { name: profile.displayName })} />
          ) : (
            <div className="shop-banner-fallback" data-tone="amber" aria-hidden="true"><SceneArt scene="shop" /></div>
          )}
          <div className="seller-card">
            <div className="seller-avatar" aria-hidden="true">{(profile.displayName || profile.username).slice(0, 1).toUpperCase()}</div>
            <div className="seller-card-body">
              <h1>{profile.displayName}</h1>
              <p className="seller-username">@{profile.username}</p>
              <div className="seller-badges">
                <span className="seller-badge seller-badge--rating" data-tone="amber">
                  {profile.totalReviews > 0
                    ? <><StarIcon /> {t('sellerProfile.rating', { rating: profile.rating.toFixed(1), count: profile.totalReviews })}</>
                    : t('sellerProfile.noReviews')}
                </span>
                {profile.verified && <span className="seller-badge seller-badge--verified">✓ {t('sellerProfile.verified')}</span>}
                <span className="seller-badge" data-tone="moss">{t(profile.isCommercial ? 'sellerProfile.commercial' : 'sellerProfile.hobbyist')}</span>
                {profile.biddingStrikes > 0 && (
                  <span className="seller-badge seller-badge--warning" title={t('directAuctions.strikes.profileHelp')}>
                    {t('directAuctions.strikes.profile', { count: profile.biddingStrikes })}
                  </span>
                )}
              </div>
              {profile.bio && <p className="seller-bio">{profile.bio}</p>}
              <p className="seller-since">{t('sellerProfile.memberSince', { date: since })}</p>
            </div>
            <div className="seller-card-actions">
              {profile.isOwn ? (
                <>
                  <Link className="shop-edit-link" to="/my-shop">{t('shop.editShop')}</Link>
                  <p className="review-hint">
                    {t('sellerTools.ownPage.body')} <Link to="/settings">{t('sellerTools.ownPage.edit')}</Link>
                  </p>
                </>
              ) : (
                <FollowSellerButton key={profile.id} sellerId={profile.id} initialFollowing={profile.isFollowing} initialCount={profile.followerCount} />
              )}
              <ShopShareBox username={profile.username} displayName={profile.displayName} />
              {!profile.isOwn && <SellerSafetyActions sellerId={profile.id} sellerName={profile.displayName || profile.username} />}
            </div>
          </div>
        </section>

        {(profile.story || profile.breedingAnimals.length > 0) && (
          <div className={`shop-about${profile.story && profile.breedingAnimals.length > 0 ? ' shop-about--both' : ''}`}>
            {profile.story && (
              <section className="shop-story" data-tone="moss" aria-labelledby="shop-story-heading">
                <h2 id="shop-story-heading">{t('shop.storyHeading')}</h2>
                <p>{profile.story}</p>
              </section>
            )}
            {profile.breedingAnimals.length > 0 && (
              <section className="shop-breeding" aria-labelledby="shop-breeding-heading">
                <SectionHeading
                  id="shop-breeding-heading"
                  title={t('shop.breedingHeading')}
                  count={profile.breedingAnimals.length}
                  note={t('shop.breedingIntro')}
                />
                <ul className="shop-breeding-grid">
                  {profile.breedingAnimals.map((animal) => <BreedingAnimalCard key={animal.id} animal={animal} />)}
                </ul>
              </section>
            )}
          </div>
        )}

        <SellerHatchPlans key={profile.id} sellerId={profile.id} />

        <div className="seller-columns">
          <section className="seller-listings" aria-labelledby="seller-listings-heading">
            <SectionHeading id="seller-listings-heading" title={t('sellerProfile.listingsHeading')}>
            <CategorySwitch
              className="seller-category"
              labelClassName="seller-category-label"
              label={t('sellerProfile.categoryLabel')}
              options={MARKETPLACE_CATEGORIES.map((value) => ({
                value,
                label: t(`sellerProfile.categoryTabs.${value}`, { count: value === 'equipment' ? profile.equipmentCount : profile.liveAnimalCount }),
              }))}
              value={category}
              onChange={changeCategory}
            />
            </SectionHeading>
            {feed.error && (
              <p role="alert" className="seller-page-error">
                {errorText(t, feed.error)}{' '}
                <button type="button" className="seller-page-retry" onClick={() => loadListings(feed.nextPage || 1)}>{t('listings.retry')}</button>
              </p>
            )}
            {feed.loading && feed.listings.length === 0 && <p className="seller-page-status">{t('listings.loading')}</p>}
            {!feed.loading && !feed.error && feed.listings.length === 0 && (
              <EmptyState
                scene="shop"
                color="amber"
                title={t(category === 'equipment' ? 'sellerProfile.noEquipment' : 'sellerProfile.noListings')}
                actions={<Link to="/marketplace">{t('navigation.backToMarketplace')}</Link>}
              />
            )}
            {feed.listings.length > 0 && (
              <ListingGrid>
                {feed.listings.map((listing) => <ListingCard key={listing.id} animal={listing} />)}
              </ListingGrid>
            )}
            {feed.nextPage && feed.listings.length > 0 && !feed.error && (
              <button type="button" className="seller-page-more" disabled={feed.loading} onClick={() => loadListings(feed.nextPage)}>
                {feed.loading ? t('listings.loadingMore') : t('sellerProfile.showMore')}
              </button>
            )}
          </section>
          <div className="seller-aside">
            <SellerReviewList sellerId={profile.id} totalReviews={profile.totalReviews} rating={profile.rating} version={reviewsVersion} />
            {/* Refreshing the profile after a review updates the rating badge; the list reloads too. */}
            {!profile.isOwn && (
              <SellerReviewForm
                profile={profile}
                onChanged={() => {
                  loadProfile();
                  setReviewsVersion((version) => version + 1);
                }}
              />
            )}
            <BuyerReviewsSection accountId={profile.id} />
          </div>
        </div>
      </div>
    </div>
  );
}
