import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import ListingCard from "../components/listings/ListingCard";
import ListingCardSkeleton from "../components/listings/ListingCardSkeleton";
import ListingGrid from "../components/listings/ListingGrid";
import EmptyState from "../components/ui/EmptyState";
import { getListingsPage } from "../api/listingsApi";
import StaffPicks from "../components/listings/StaffPicks";
import RecentlyViewed from "../components/listings/RecentlyViewed";
import "./HomePage.css";
import { Link } from "react-router";
import useFeature from "../hooks/useFeature";
import SceneArt from "../components/art/SceneArt";
import monitorSmall from "../assets/savannah-monitor-900.webp";
import monitorLarge from "../assets/savannah-monitor-1800.webp";

// Why sell here rather than in a LINE or Facebook group. The auction point only shows while auctions are on.
const HOME_POINTS = ["findable", "allowed", "privacy"];

// The pages beside the marketplace: [strings key, path, name's string, colour]. The key is also the drawing.
const EXPLORE = [
  ["hatches", "/hatches", "hatches.title", "moss"],
  ["wanted", "/wanted", "sellerTools.wanted.title", "amber"],
  ["rehoming", "/rehoming", "rehoming.title", "clay"],
  ["passports", "/passports", "siteFooter.passports", "teal"],
  ["pairing", "/tools/pairing-calculator", "pairing.footerLink", "plum"],
  ["expos", "/expos", "sellerTools.expos.title", "teal"],
  ["vets", "/vets", "vets.footerLink", "moss"],
  ["shop", "/sell-on-reptilian", "sellOnReptilian.footerLink", "amber"],
];

// The first three lead as large cards: what a new buyer is most likely to want next. The rest sit in
// one compact row, so the section doesn't put eight equal choices in front of people at once.
const EXPLORE_MAIN = EXPLORE.slice(0, 3);
const EXPLORE_MORE = EXPLORE.slice(3);

const pickFeaturedListings = (listings) => [...listings].sort(() => Math.random() - 0.5).slice(0, 6);

export default function HomePage() {
  const { t } = useTranslation();
  const auctionsOn = useFeature("auctions");
  const points = auctionsOn ? [...HOME_POINTS, "auctions"] : HOME_POINTS;
  const [listings, setListings] = useState([]);
  const [featuredListings, setFeaturedListings] = useState([]);
  const [visibleCount, setVisibleCount] = useState(1);
  const [status, setStatus] = useState("loading");
  const featuredGridRef = useRef(null);

  // Featured cards are drawn from the newest page only, so the home page stays a single small request.
  const loadListings = () => {
    setStatus("loading");
    getListingsPage()
      .then(({ results: loadedListings }) => {
        setListings(loadedListings);
        setFeaturedListings(pickFeaturedListings(loadedListings));
        setStatus("ready");
      })
      .catch(() => setStatus("error"));
  };

  useEffect(loadListings, []);

  useEffect(() => {
    const updateVisibleCount = () => {
      const gridWidth = featuredGridRef.current?.clientWidth || 0;
      const minimumCardWidth = 280;
      const gap = 16;
      const fittingCount = Math.floor((gridWidth + gap) / (minimumCardWidth + gap));
      setVisibleCount(Math.max(1, Math.min(6, fittingCount)));
    };

    updateVisibleCount();
    const observer = new ResizeObserver(updateVisibleCount);
    if (featuredGridRef.current) observer.observe(featuredGridRef.current);
    return () => observer.disconnect();
  }, []);

  const refreshFeatured = () => setFeaturedListings(pickFeaturedListings(listings));
  return (
    <div className="home-page">
      <section className="home-hero" data-tone="moss">
        <div className="home-hero-inner">
          <div className="home-hero-text">
            <h1>{t("home.heading")}</h1>
            <p>{t(auctionsOn ? "home.introWithAuctions" : "home.intro")}</p>
            <div className="home-hero-actions">
              <Link to="/marketplace" className="home-primary-action">{t("home.browse")}</Link>
              <Link to="/sell" className="home-secondary-action">{t("home.sell")}</Link>
            </div>
          </div>
        </div>
        {/* The site owner's own savannah monitor, where Reptilian started. It stays on the home page. */}
        <img
          className="home-hero-photo"
          src={monitorLarge}
          srcSet={`${monitorSmall} 900w, ${monitorLarge} 1800w`}
          sizes="(max-width: 1023px) 100vw, (max-width: 1199px) 60vw, 48vw"
          width="1800"
          height="1242"
          alt={t("homeExplore.monitorAlt")}
          fetchPriority="high"
        />
      </section>
      <section className="home-featured">
        <div className="home-featured-inner">
          <div className="home-featured-heading">
            <div>
              <h2>{t("home.featuredHeading")}</h2>
              <p>{t("home.featuredIntro")}</p>
            </div>
            {listings.length > 1 && (
              <button type="button" className="home-refresh" onClick={refreshFeatured}>{t("home.refresh")}</button>
            )}
          </div>
          {/* The grid stays mounted in every state: its width decides how many cards fit. */}
          <ListingGrid ref={featuredGridRef} variant="featured">
            {status === "loading" && Array.from({ length: visibleCount }, (_, index) => <ListingCardSkeleton key={index} />)}
            {featuredListings.slice(0, visibleCount).map((animal) => <ListingCard key={animal.id} animal={animal} />)}
          </ListingGrid>
          {status === "loading" && <p className="sr-only" role="status">{t("listings.loading")}</p>}
          {status === "error" && (
            <EmptyState
              tone="error"
              title={t("home.loadErrorTitle")}
              actions={<button type="button" onClick={loadListings}>{t("listings.retry")}</button>}
            >
              {t("home.loadErrorBody")}
            </EmptyState>
          )}
          {status === "ready" && listings.length === 0 && (
            <EmptyState
              title={t("home.emptyTitle")}
              actions={<Link to="/sell" className="empty-state-primary">{t("home.emptyAction")}</Link>}
            >
              {t("home.emptyBody")}
            </EmptyState>
          )}
        </div>
      </section>
      <RecentlyViewed />
      <StaffPicks />
      <section className="home-explore" aria-labelledby="home-explore-heading">
        <div className="home-featured-inner">
          <div className="home-featured-heading">
            <div>
              <h2 id="home-explore-heading">{t("homeExplore.heading")}</h2>
              <p>{t("homeExplore.intro")}</p>
            </div>
          </div>
          <ul className="home-explore-list">
            {EXPLORE_MAIN.map(([key, to, name, tone]) => (
              <li key={key}>
                <Link to={to} className="home-explore-card" data-tone={tone}>
                  <SceneArt scene={key} />
                  <span className="home-explore-name">{t(name)}</span>
                  <span className="home-explore-text">{t(`homeExplore.items.${key}`)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <h3 className="home-explore-more-heading">{t("homeExploreMore.heading")}</h3>
          <ul className="home-explore-more">
            {EXPLORE_MORE.map(([key, to, name, tone]) => (
              <li key={key}>
                <Link to={to} className="home-explore-mini" data-tone={tone}>
                  <span className="home-explore-mini-art"><SceneArt scene={key} /></span>
                  <span className="home-explore-mini-name">{t(name)}</span>
                  <span className="home-explore-mini-text">{t(`homeExplore.items.${key}`)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section className="home-story">
        <div className="home-story-inner">
          <h2>{t("home.storyHeading")}</h2>
          <p className="home-story-intro">{t("home.storyBody")}</p>
          {/* The content really is a comparison, so it's laid out as one: what each thing is like in a
              chat group beside what it's like here. */}
          <div className="home-compare">
            <div className="home-compare-head" aria-hidden="true">
              <span />
              <span>{t("homeCompare.lineColumn")}</span>
              <span>{t("homeCompare.reptilianColumn")}</span>
            </div>
            <ul className="home-compare-rows">
              {points.map((point) => (
                <li key={point} className="home-compare-row">
                  <h3>{t(`home.points.${point}.title`)}</h3>
                  <p className="home-compare-line">
                    <span className="home-compare-label">{t("homeCompare.lineColumn")}</span>
                    {t(`homeCompare.rows.${point}.line`)}
                  </p>
                  <p className="home-compare-here">
                    <span className="home-compare-label">{t("homeCompare.reptilianColumn")}</span>
                    {t(`homeCompare.rows.${point}.reptilian`)}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
