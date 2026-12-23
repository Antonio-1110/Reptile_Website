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

// Why sell here rather than in a LINE or Facebook group. The auction point only shows while auctions are on.
const HOME_POINTS = ["findable", "allowed", "privacy"];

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
      {/* Animals first: the headline is short and the newest labels follow straight after it, like
          walking up to an expo table, rather than a stock photo standing in for the listings. */}
      <section className="home-hero">
        <div className="home-hero-inner">
          <h1>{t("home.heading")}</h1>
          <div className="home-hero-side">
            <p>{t(auctionsOn ? "home.introWithAuctions" : "home.intro")}</p>
            <div className="home-hero-actions">
              <Link to="/marketplace" className="home-primary-action">{t("home.browse")}</Link>
              <Link to="/sell" className="home-secondary-action">{t("home.sell")}</Link>
            </div>
          </div>
        </div>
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
