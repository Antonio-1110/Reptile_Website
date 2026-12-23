// Marketplace sort options: the API `ordering` each one sends (backend/post/views.py ListingOrderingFilter).
// Each ends in a tie-breaker so paging never repeats or skips listings with equal values.
export const LISTING_SORTS = {
  relevance: "relevance",
  recommended: "recommended",
  newest: "-created_at,-id",
  priceLow: "price,-id",
  priceHigh: "-price,-id",
};

export const DEFAULT_LISTING_SORT = "recommended";

// "Best match" only means something with search text; it's the default then.
export const SEARCH_LISTING_SORT = "relevance";

export function sortOptionsFor(hasSearchText) {
  return Object.keys(LISTING_SORTS).filter((key) => hasSearchText || key !== SEARCH_LISTING_SORT);
}
