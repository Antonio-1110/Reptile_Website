import "./MarketplacePage.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import FilterSidebar from "../components/filters/FilterSidebar";
import EndOfResultsCard from "../components/listings/EndOfResultsCard";
import ListingCard from "../components/listings/ListingCard";
import ListingCardSkeleton from "../components/listings/ListingCardSkeleton";
import ListingGrid from "../components/listings/ListingGrid";
import { createSavedSearch, getListingFacets, getListingsPage, getSavedSearches, getSearchSuggestions, isLoggedIn, listingQueryString, parseListingQuery, updateSavedSearch } from "../api/listingsApi";
import { DEFAULT_LISTING_SORT, LISTING_SORTS, SEARCH_LISTING_SORT, sortOptionsFor } from "../constants/listingSort";
import useDebouncedValue from "../hooks/useDebouncedValue";
import usePageMeta from "../hooks/usePageMeta";
import { buildMarketplaceUrl, readMarketplaceCategory, withMarketplaceCategory } from "../utils/marketplaceSearch";
import { rememberMarketplace } from "../utils/marketplaceReturn";
import { Link, useLocation, useNavigate } from "react-router";
import BookmarkIcon from "../components/ui/BookmarkIcon";
import { HeartIcon } from "../components/ui/Icons";

const initialFilters = {
  minPrice: "", maxPrice: "", minSize: "", maxSize: "",
  minPostedDays: "", maxPostedDays: "", sex: [],
  locations: [], includeLocations: true, lifeStages: [], includeLifeStages: true,
  minAgeYears: "", maxAgeYears: "", minWeight: "", maxWeight: "",
  diets: [], includeDiets: true, shippingMethods: [], includeShipping: true,
  equipmentTypes: [], conditions: [],
};

// Start fetching the next page while the user is still this far above the end of the grid.
const PREFETCH_MARGIN = "800px";

// loadingPage / failedPage: which page is in flight or last failed (null when none).
const emptyFeed = { listings: [], count: 0, nextPage: 1, loadingPage: 1, failedPage: null };

export default function MarketplacePage({ searchTerm = "", searchTags = [], onClearSearch }) {
  const { t } = useTranslation();
  usePageMeta(t("navigation.browseMarketplace"), t("home.intro"));
  const location = useLocation();
  const navigate = useNavigate();
  // "live_animal" or "equipment": which kind of listing the whole page shows. It lives in the URL,
  // so a link to the other category (or Back) switches it without remounting the page.
  const category = readMarketplaceCategory(location.search);
  // ?filters= brings the sidebar back after signing in to save a search (see saveSearch) or from a
  // listing (see marketplaceReturn); it then leaves the URL, which would go stale as the filters change.
  const [filters, setFilters] = useState(() => {
    const restored = new URLSearchParams(location.search).get("filters");
    return restored ? { ...initialFilters, ...parseListingQuery(restored).filters } : initialFilters;
  });
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!params.has("filters")) return;
    params.delete("filters");
    navigate({ search: params.toString() }, { replace: true });
  }, [location.search, navigate]);
  const debouncedFilters = useDebouncedValue(filters, 300);
  // null until the visitor picks one: then "Best match" while there's a search term, else the default.
  const [pickedSort, setSort] = useState(null);
  const hasSearchText = Boolean(searchTerm.trim());
  const sort = pickedSort && (pickedSort !== SEARCH_LISTING_SORT || hasSearchText)
    ? pickedSort
    : (hasSearchText ? SEARCH_LISTING_SORT : DEFAULT_LISTING_SORT);
  const [feed, setFeed] = useState(emptyFeed);
  const queryIdRef = useRef(0);
  const sentinelRef = useRef(null);

  const query = useMemo(
    () => ({ category, search: searchTerm, tags: searchTags, filters: debouncedFilters, ordering: LISTING_SORTS[sort] }),
    [category, searchTerm, searchTags, debouncedFilters, sort],
  );

  useEffect(() => rememberMarketplace(location.search, listingQueryString(query)), [location.search, query]);

  // Loads one page for the current query. Responses for an outdated query are dropped, so changing a
  // filter mid-request can't mix old results into the new list.
  const fetchPage = useCallback((page) => {
    const queryId = queryIdRef.current;
    setFeed((current) => ({ ...current, loadingPage: page, failedPage: null }));
    getListingsPage({ ...query, page })
      .then(({ results, count, hasMore }) => {
        if (queryId !== queryIdRef.current) return;
        setFeed((current) => ({
          listings: page === 1 ? results : [...current.listings, ...results],
          count,
          nextPage: hasMore ? page + 1 : null,
          loadingPage: null,
          failedPage: null,
        }));
      })
      .catch(() => {
        if (queryId !== queryIdRef.current) return;
        setFeed((current) => ({ ...current, loadingPage: null, failedPage: page }));
      });
  }, [query]);

  // New search or filters: start over from page 1 (the previous results stay visible until it arrives).
  useEffect(() => {
    queryIdRef.current += 1;
    fetchPage(1);
  }, [fetchPage]);

  // Counts beside each sidebar option. They don't depend on the sort, so a sort change doesn't refetch.
  const [facets, setFacets] = useState(null);
  const facetQuery = useMemo(() => ({ category, search: searchTerm, tags: searchTags, filters: debouncedFilters }), [category, searchTerm, searchTags, debouncedFilters]);
  useEffect(() => {
    let cancelled = false;
    getListingFacets(facetQuery)
      .then((result) => !cancelled && setFacets(result))
      .catch(() => !cancelled && setFacets(null));
    return () => { cancelled = true; };
  }, [facetQuery]);

  // Infinite scroll: when the sentinel below the grid comes near the viewport, fetch the next page.
  // The observer is rebuilt after every load, so a short page on a tall screen keeps loading until
  // the viewport is filled.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || feed.loadingPage || feed.failedPage || feed.nextPage === null) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && fetchPage(feed.nextPage),
      { rootMargin: `0px 0px ${PREFETCH_MARGIN} 0px` },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [feed.loadingPage, feed.failedPage, feed.nextPage, fetchPage]);

  const hasListings = feed.listings.length > 0;
  const isFirstLoad = feed.loadingPage === 1 && !hasListings;
  const isRefreshing = feed.loadingPage === 1 && hasListings;
  const isLoadingMore = feed.loadingPage > 1;
  const reachedEnd = !feed.loadingPage && !feed.failedPage && feed.nextPage === null;
  // "Did you mean …?" when a search found nothing and a close spelling exists.
  const [didYouMean, setDidYouMean] = useState(null);
  const noResults = reachedEnd && feed.count === 0 && hasSearchText;
  useEffect(() => {
    setDidYouMean(null);
    if (!noResults) return undefined;
    let cancelled = false;
    getSearchSuggestions(searchTerm)
      .then((result) => {
        if (cancelled) return;
        const suggestion = result.didYouMean;
        if (suggestion && suggestion.toLowerCase() !== searchTerm.trim().toLowerCase()) setDidYouMean(suggestion);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [noResults, searchTerm]);
  const errorMessage = feed.failedPage && t(feed.failedPage === 1 ? "listings.loadError" : "listings.loadMoreError");
  // "Save this search": null, "saving", "saved", "empty" (nothing to save) or an error message.
  const [saveState, setSaveState] = useState(null);
  useEffect(() => setSaveState(null), [query]);
  // The saved search being edited ({ id, name }), opened from the saved searches page with
  // ?saved=<id>. Its search goes into the URL and its filters into the sidebar; the id then leaves the
  // URL, so the edit carries on while the user changes the search from the header.
  const [editingSearch, setEditingSearch] = useState(null);
  const savedSearchId = new URLSearchParams(location.search).get("saved");
  useEffect(() => {
    if (!savedSearchId || !isLoggedIn()) return;
    let cancelled = false;
    getSavedSearches()
      .then((searches) => {
        if (cancelled) return;
        const saved = searches.find((item) => String(item.id) === savedSearchId);
        if (!saved) throw new Error(t("savedSearches.openError"));
        const { search, tags, filters: savedFilters } = parseListingQuery(saved.query);
        setFilters({ ...initialFilters, ...savedFilters });
        setEditingSearch({ id: saved.id, name: saved.name });
        navigate(buildMarketplaceUrl(search, tags), { replace: true });
      })
      .catch((error) => !cancelled && setSaveState(error.message));
    return () => { cancelled = true; };
  }, [savedSearchId, navigate, t]);

  const saveSearch = async () => {
    const queryString = listingQueryString(query);
    // Saving the whole marketplace would email every new listing; ask for a search or filter first.
    if (!queryString) {
      setSaveState("empty");
      return;
    }
    if (!isLoggedIn()) {
      const params = new URLSearchParams(location.search);
      params.set("filters", queryString);
      navigate(`/signin?next=${encodeURIComponent(`/marketplace?${params}`)}`, { state: { signInRequired: true } });
      return;
    }
    setSaveState("saving");
    try {
      if (editingSearch) await updateSavedSearch(editingSearch.id, { query: queryString });
      else await createSavedSearch(queryString, searchTerm.trim());
      setSaveState("saved");
    } catch (error) {
      setSaveState(error.message);
    }
  };
  const saveMessage = ["saving", "saved"].includes(saveState)
    ? null
    : saveState === "empty" ? t("savedSearches.nothingToSave") : saveState;

  const changeCategory = (value) => {
    navigate(withMarketplaceCategory(value, location.search), { replace: true });
  };
  const clearFilters = () => {
    setFilters(initialFilters);
    if (searchTerm || searchTags.length) onClearSearch?.();
  };

  return (
    <div className="marketplace-page">
      <div className="marketplace-layout">
        <FilterSidebar category={category} onCategoryChange={changeCategory} filters={filters} setFilters={setFilters} facets={facets} />
        <main className="marketplace-main">
          <div className="marketplace-results" aria-busy={Boolean(feed.loadingPage)}>
            <div className="marketplace-heading-row">
              {/* The count is only known once a page has loaded; "(0)" while loading would read as "no results". */}
              <h1 className="marketplace-heading">
                {hasListings || reachedEnd ? t("listings.available", { count: feed.count }) : t("listings.heading")}
              </h1>
              <div className="marketplace-heading-actions">
                <label className="marketplace-sort">
                  <span className="marketplace-sort-label">{t("listingSort.label")}</span>
                  <select value={sort} onChange={(event) => setSort(event.target.value)}>
                    {sortOptionsFor(hasSearchText).map((key) => <option key={key} value={key}>{t(`listingSort.${key}`)}</option>)}
                  </select>
                </label>
                {isLoggedIn() && <Link to="/saved" className="marketplace-saved-link"><HeartIcon /> {t("favorites.title")}</Link>}
                {/* Saved searches (and their email alerts) cover live animals only. Signed-out
                    visitors see the button too, and sign in when they press it. */}
                {category === "live_animal" && (
                  <div className="marketplace-save-search">
                    {saveState === "saved" ? (
                      <p role="status">
                        {t(editingSearch ? "savedSearches.updated" : "savedSearches.savedNote")}{" "}
                        <Link to="/saved-searches">{t("savedSearches.manage")}</Link>
                      </p>
                    ) : (
                      <>
                        {editingSearch && <Link to="/saved-searches" className="marketplace-save-cancel">{t("savedSearches.cancel")}</Link>}
                        <button type="button" onClick={saveSearch} disabled={saveState === "saving"}>
                          <BookmarkIcon />
                          {/* Icon only on phones, where the label would wrap the row. */}
                          <span className="marketplace-save-label">{t(editingSearch ? "savedSearches.update" : "savedSearches.save")}</span>
                        </button>
                      </>
                    )}
                    {/* Floats under the button, so a message doesn't push the listings down. */}
                    {saveMessage && <p role="alert" className="marketplace-save-message">{saveMessage}</p>}
                  </div>
                )}
              </div>
            </div>
            {editingSearch && category === "live_animal" && (
              <p className="marketplace-editing-note" role="status">{t("savedSearches.editing", { name: editingSearch.name })}</p>
            )}
            {didYouMean && (
              <p className="marketplace-did-you-mean" role="status">
                {t("searchHelp.didYouMean")}{" "}
                <button type="button" onClick={() => navigate(buildMarketplaceUrl(didYouMean, searchTags))}>{didYouMean}</button>
              </p>
            )}
            {isFirstLoad && (
              <>
                <p className="sr-only" role="status">{t("listings.loading")}</p>
                <ListingGrid>
                  {Array.from({ length: 6 }, (_, index) => <ListingCardSkeleton key={index} />)}
                </ListingGrid>
              </>
            )}

            {(hasListings || reachedEnd) && (
              <div className={`marketplace-feed${isRefreshing ? " is-refreshing" : ""}`}>
                {/* Cards title themselves with h3, so the feed needs an h2 between them and the page's h1. */}
                <h2 className="sr-only">{t("listingCard.resultsHeading")}</h2>
                <ListingGrid>
                  {feed.listings.map((listing) => <ListingCard key={`${listing.kind || "animal"}-${listing.id}`} animal={listing} />)}
                  {reachedEnd && <EndOfResultsCard empty={feed.count === 0} onClearFilters={clearFilters} />}
                </ListingGrid>
              </div>
            )}

            {/* data-more-to-come keeps the footer away until the last page is in (Footer.css). */}
            <div ref={sentinelRef} className="marketplace-sentinel" aria-hidden="true" data-more-to-come={!feed.failedPage && !reachedEnd} />
            {isLoadingMore && (
              <p className="marketplace-status marketplace-status--more" role="status">{t("listings.loadingMore")}</p>
            )}
            {errorMessage && (
              <p className="marketplace-status marketplace-status--more" role="alert">
                {errorMessage}{" "}
                <button type="button" className="marketplace-retry" onClick={() => fetchPage(feed.failedPage)}>
                  {t("listings.retry")}
                </button>
              </p>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
