// Listings this browser opened lately, newest first, for the home page's "Recently viewed" row. Kept
// in localStorage only: nothing about it reaches the server.
const KEY = "reptilian-recently-viewed";
const LIMIT = 12;

export function readRecentlyViewed() {
  try {
    const items = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(items) ? items.filter((item) => item && item.id && item.title) : [];
  } catch {
    return [];
  }
}

export function rememberViewed(listing, category = "live_animal") {
  if (!listing?.id) return;
  const entry = {
    id: listing.id,
    category,
    title: listing.title,
    image: listing.thumbnail || listing.image || "",
    price: listing.price ?? null,
  };
  const rest = readRecentlyViewed().filter((item) => !(item.id === entry.id && item.category === category));
  try {
    localStorage.setItem(KEY, JSON.stringify([entry, ...rest].slice(0, LIMIT)));
  } catch {
    // Full or unavailable storage just means no history.
  }
}

export function clearRecentlyViewed() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
