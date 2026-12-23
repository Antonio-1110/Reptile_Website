import { authFetch, isLoggedIn } from "./authApi";
import { API_URL, apiFetch, requestFailedMessage } from "./http";

// Buyer and seller tools: renewing and pricing listings, listing stats, following sellers, wanted
// ads, species care sheets and the expo calendar.

const base = (category) => (category === "equipment" ? "/posts/equipment/" : "/posts/live-animals/");

async function publicGet(path) {
  const response = await apiFetch(`${API_URL}${path}`, { method: "GET" });
  if (!response.ok) {
    const error = new Error(requestFailedMessage(response.status));
    error.status = response.status;
    throw error;
  }
  return response.json();
}

// Signed-in readers get their own flags (is_mine, replied); a dead token falls back to anonymous.
async function readWithViewer(path) {
  if (!isLoggedIn()) return publicGet(path);
  try {
    return await authFetch(path, { method: "GET" });
  } catch (error) {
    if (error.status === 401) return publicGet(path);
    throw error;
  }
}

export function renewListing(id, category) {
  return authFetch(`${base(category)}${id}/renew/`, { method: "POST" });
}

export function recordSalePrice(id, category, amount) {
  return authFetch(`${base(category)}${id}/sale-price/`, { method: "POST", body: JSON.stringify({ amount }) });
}

// {"live_animal-12": {views, saves, inquiries}, ...} for the seller's listings (last `days` days).
export async function getListingPerformance() {
  const [live, equipment] = await Promise.all([
    authFetch("/posts/live-animals/mine/performance/", { method: "GET" }),
    authFetch("/posts/equipment/mine/performance/", { method: "GET" }),
  ]);
  const byKey = {};
  live.results.forEach((row) => { byKey[`live_animal-${row.id}`] = row; });
  equipment.results.forEach((row) => { byKey[`equipment-${row.id}`] = row; });
  return { days: live.days, byKey };
}

export function setFollowing(sellerId, on) {
  return authFetch(`/sellers/${sellerId}/follow/`, { method: on ? "POST" : "DELETE" });
}

export function getFollowing() {
  return authFetch("/account/following/", { method: "GET" });
}

function normalizeWanted(ad) {
  return {
    id: ad.id,
    title: ad.title,
    description: ad.description || "",
    speciesId: ad.species,
    speciesName: ad.species_name || "",
    budgetMax: ad.budget_max,
    location: ad.location,
    status: ad.status,
    buyer: ad.buyer,
    replyCount: ad.reply_count || 0,
    isMine: Boolean(ad.is_mine),
    replied: Boolean(ad.replied),
    createdAt: ad.created_at,
  };
}

export async function getWantedPage({ page = 1, species = "", location = "" } = {}) {
  const params = new URLSearchParams({ page });
  if (species) params.set("species", species);
  if (location) params.set("location", location);
  const payload = await readWithViewer(`/wanted/?${params}`);
  return { ...payload, results: payload.results.map(normalizeWanted) };
}

export async function getMyWanted() {
  return (await authFetch("/wanted/mine/", { method: "GET" })).map(normalizeWanted);
}

// Flag a wanted ad for staff, like a listing report ({ reason, details }); returns { detail }.
export const reportWanted = (id, { reason, details }) => authFetch(`/wanted/${id}/report/`, {
  method: "POST",
  body: JSON.stringify({ reason, details }),
});

export async function getWanted(id) {
  return normalizeWanted(await readWithViewer(`/wanted/${id}/`));
}

export async function createWanted({ title, description, species, budgetMax, location }) {
  const body = { title, description, location, species: species || null, budget_max: budgetMax === "" ? null : budgetMax };
  return normalizeWanted(await authFetch("/wanted/", { method: "POST", body: JSON.stringify(body) }));
}

export async function setWantedStatus(id, status) {
  return normalizeWanted(await authFetch(`/wanted/${id}/`, { method: "PATCH", body: JSON.stringify({ status }) }));
}

export function deleteWanted(id) {
  return authFetch(`/wanted/${id}/`, { method: "DELETE" });
}

export function getWantedReplies(id) {
  return authFetch(`/wanted/${id}/replies/`, { method: "GET" });
}

export function replyToWanted(id, { message, listingKey = "" }) {
  const body = { message };
  if (listingKey) {
    const [listingType, listingId] = listingKey.split("-");
    body.listing_type = listingType;
    body.listing_id = Number(listingId);
  }
  return authFetch(`/wanted/${id}/replies/`, { method: "POST", body: JSON.stringify(body) });
}

export function getCareSheet(speciesId) {
  return publicGet(`/posts/species/${speciesId}/care/`);
}

export function getSpeciesInfo(speciesId) {
  return publicGet(`/posts/species/${speciesId}/`);
}

export function getExpos() {
  return publicGet("/site/expos/");
}

// --- Seller tools page: away mode, saved replies and the sales record (/api/v1/seller-tools/) ---

// { away, away_until, away_message, away_since }
export function getAwayMode() {
  return authFetch("/seller-tools/away/", { method: "GET" });
}

// `until` is a yyyy-mm-dd date or "" (no end date).
export function setAwayMode({ away, until = "", message = "" }) {
  return authFetch("/seller-tools/away/", {
    method: "PUT",
    body: JSON.stringify(away ? { away: true, away_until: until || null, away_message: message } : { away: false }),
  });
}

export async function getSavedReplies() {
  const data = await authFetch("/seller-tools/saved-replies/", { method: "GET" });
  // The list isn't paginated, but accept a page object too rather than crash on one.
  return Array.isArray(data) ? data : (data?.results || []);
}

export function createSavedReply({ title, body }) {
  return authFetch("/seller-tools/saved-replies/", { method: "POST", body: JSON.stringify({ title, body }) });
}

export function updateSavedReply(id, { title, body }) {
  return authFetch(`/seller-tools/saved-replies/${id}/`, { method: "PATCH", body: JSON.stringify({ title, body }) });
}

export function deleteSavedReply(id) {
  return authFetch(`/seller-tools/saved-replies/${id}/`, { method: "DELETE" });
}

// { summary: { count, priced_count, sale_total }, results: [{ type, listing_id, title, label, species,
// genetics, sex, asking_price, sale_price, sold_at }] }
export function getSalesRecord() {
  return authFetch("/seller-tools/sales/", { method: "GET" });
}

// Downloads the sales record as a CSV spreadsheet (it needs the sign-in token, so a plain link won't do).
export async function downloadSalesRecord() {
  const response = await authFetch("/seller-tools/sales/download/", { method: "GET", raw: true });
  const blob = await response.blob();
  const match = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") || "");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = match ? match[1] : "reptilian-sales.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Fills a saved reply's {listing} and {buyer} placeholders for one conversation.
export function fillSavedReply(body, { listing = "", buyer = "" } = {}) {
  return body.replaceAll("{listing}", listing).replaceAll("{buyer}", buyer);
}
