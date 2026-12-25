import { readMarketplaceCategory } from "./marketplaceSearch";

// The marketplace as it was last seen in this tab (search, tags and sidebar filters), so a listing's
// "Back to marketplace" returns to it. Session storage: another tab is another search.
const KEY = "marketplaceReturn";

/** @param search the page's URL search; @param filterQuery its filters, as the marketplace's ?filters= takes them. */
export function rememberMarketplace(search, filterQuery) {
  const params = new URLSearchParams(search);
  if (filterQuery) params.set("filters", filterQuery);
  else params.delete("filters");
  try {
    sessionStorage.setItem(KEY, params.toString());
  } catch {
    // Storage can be blocked; the link then opens the plain marketplace.
  }
}

export function marketplaceReturnUrl(category) {
  const plain = category === "live_animal" ? "/marketplace" : `/marketplace?category=${category}`;
  let search = null;
  try {
    search = sessionStorage.getItem(KEY);
  } catch {
    return plain;
  }
  return search && readMarketplaceCategory(search) === category ? `/marketplace?${search}` : plain;
}
