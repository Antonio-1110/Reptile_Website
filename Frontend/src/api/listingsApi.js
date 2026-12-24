import { authFetch, isLoggedIn } from "./authApi";
import { getLocationCode, getLocationKey } from "../constants/locations";
import { API_URL, apiFetch, requestFailedMessage } from "./http";

const sexCodes = { male: "1.0", female: "0.1", unsexed: "unsexed" };

const sexKeys = Object.fromEntries(Object.entries(sexCodes).map(([key, code]) => [code, key]));

export function getSexKey(code) {
  return sexKeys[code] || "unsexed";
}

function normalizeListing(item) {
  return {
    ...item,
    // A listing waiting on a species review (only its owner sees it) shows the name as typed.
    species: item.species_name || item.species_review?.name,
    // The species' id, for its page and care sheet (/species/:id).
    speciesId: typeof item.species === "number" ? item.species : null,
    speciesReview: item.species_review || null,
    seller: item.seller?.display_name || item.seller?.username,
    sellerTag: item.seller?.username,
    sellerId: item.seller?.id,
    // Whether the seller takes LINE messages; the LINE link itself comes from openLineChat.
    sellerLineChat: Boolean(item.seller?.line_chat),
    // The seller's rating, from the same reviews their page lists.
    rating: item.seller?.seller_rating ?? 0,
    reviewCount: item.seller?.total_reviews ?? 0,
    location: getLocationKey(item.location) || item.location,
    lifeStage: item.life_stage,
    ageYears: item.age_years,
    size: item.size_cm,
    weight: item.weight_grams,
    status: item.status || "available",
    shippingMethods: item.shipping_methods || [],
    isFavorite: Boolean(item.is_favorite), // saved by the signed-in viewer
    isHidden: Boolean(item.is_hidden), // hidden by moderation; only its owner (and staff) ever see it
    postedDays: item.posted_days ?? 0,
    guideNotes: item.guide_notes || "",
    // A free adoption (the rehoming section): no price, and "sold" means adopted.
    isRehoming: Boolean(item.is_rehoming),
    rehomingReason: item.rehoming_reason || "",
    gallery: item.gallery || [],
    // A clutch listing's animals (only on the listing itself) and their counts by status (also on cards).
    clutch: (item.clutch || []).map(normalizeClutchAnimal),
    clutchSummary: item.clutch_summary || null,
    // `needs_renewal` is only filled in (true or false) for the listing's own seller.
    isOwn: typeof item.needs_renewal === "boolean",
    passport: item.passport || null, // the animal's public passport code, on the listing page only
    // Swaps: the seller would take a trade, and says what for (public text, no contact details).
    openToTrades: Boolean(item.open_to_trades),
    tradeWants: item.trade_wants || "",
    // The price before a recent cut ("Price dropped"), or null.
    priceWas: item.price_was ?? null,
    // Away mode: { until, message } while the seller is away (no inquiries), else null.
    sellerAway: item.seller?.away || null,
    // Species that need a permit or are on a CITES appendix: { rule, note, cites }, else null.
    speciesTrade: item.species_trade || null,
    // "", "needed", "pending", "approved" or "rejected"; the number and note only reach the seller.
    permitStatus: item.permit_status || "",
    permitNumber: item.permit_number || "",
    permitNote: item.permit_note || "",
  };
}

function normalizeClutchAnimal(animal) {
  return { ...animal, genes: animal.genes || [], price: animal.price ?? null };
}

// Equipment has no species, sex or genes; `kind` tells the card which layout to use (the API's own
// `category` field on equipment is its type, e.g. "heating").
function normalizeEquipment(item) {
  return {
    ...normalizeListing(item),
    kind: "equipment",
    equipmentCategory: item.category,
    condition: item.condition,
    genes: [],
  };
}

export { isLoggedIn } from "./authApi";

async function request(path) {
  const response = await apiFetch(`${API_URL}${path}`);
  if (!response.ok) {
    const error = new Error(requestFailedMessage(response.status));
    // Lets pages tell "this doesn't exist" (404) apart from "couldn't load it right now".
    error.status = response.status;
    throw error;
  }
  return response.json();
}

const requestWithAuth = authFetch;

// Public listing reads, sent with the viewer's token when there is one so `is_favorite` is theirs. A
// token that can't be refreshed any more mustn't break a public page, so a 401 retries anonymously.
async function readListings(path) {
  try {
    return await authFetch(path, { method: "GET" });
  } catch (error) {
    if (error.status === 401) return request(path);
    throw error;
  }
}
const requestWithAuthGet = (path) => authFetch(path, { method: "GET" });

// List endpoints are paginated (DRF PAGE_SIZE); the UI filters client-side, so it needs every page.
async function requestAllPages(path, fetchPage = request) {
  const results = [];
  for (let page = 1; ; page += 1) {
    const payload = await fetchPage(`${path}?page=${page}`);
    if (!Array.isArray(payload.results)) return payload;
    results.push(...payload.results);
    if (!payload.next) return results;
  }
}

export async function getCurrentProfile() {
  return requestWithAuth("/account/profile/", { method: "GET" });
}

// Public list of account plans with their limits (hobbyist, commercial, commercial_paid).
export async function getAccountPlans() {
  return request("/account/plans/");
}

// Partial update of the signed-in user's profile; `fields` uses backend names (phone_number, line_id, …).
export async function updateCurrentProfile(fields) {
  return requestWithAuth("/account/profile/", { method: "PATCH", body: JSON.stringify(fields) });
}

// The species list the editor suggests from: [{ id, name, aliases }].
export async function getSpecies() {
  return requestAllPages("/posts/species/");
}

function listingEndpoint(category, id) {
  const base = category === "equipment" ? "/posts/equipment/" : "/posts/live-animals/";
  return id ? `${base}${id}/` : base;
}

// A species picked from the list is sent by id; anything typed is sent as written, and the server
// either recognises it (a species name or alias) or holds the listing for a species review.
// The editor's clutch rows → the API's `clutch`. A row loaded from the listing keeps its `id`, so the
// server updates that animal rather than replacing it.
export function buildClutchPayload(rows) {
  return rows.map((row) => ({
    ...(row.id ? { id: row.id } : {}),
    label: row.label.trim(),
    sex: sexCodes[row.sex] || row.sex,
    genetics: row.genetics.trim(),
    price: row.price === "" || row.price == null ? null : Number(row.price),
    status: row.status,
  }));
}

function buildLiveAnimalFields(formData) {
  // A rehoming is one free animal, never a clutch.
  const isClutch = Boolean(formData.isClutch) && !formData.isRehoming;
  return {
    ...(formData.speciesId ? { species: formData.speciesId } : { requested_species: formData.species.trim() }),
    // A clutch's sex is per animal, and an empty list turns a clutch back into a single animal.
    sex: isClutch ? "unsexed" : (sexCodes[formData.sex] || formData.sex),
    // Only sent for a clutch, or to turn one back into a single animal (`wasClutch`: it had animals when loaded).
    ...(isClutch ? { clutch: buildClutchPayload(formData.clutch || []) } : formData.wasClutch ? { clutch: [] } : {}),
    genetics: formData.genetics.trim(),
    life_stage: formData.lifeStage,
    age_years: formData.ageYears === "" ? null : Number(formData.ageYears),
    weight_grams: formData.weight === "" ? null : Number(formData.weight),
    size_cm: formData.size === "" ? null : Number(formData.size),
    diets: formData.diets,
    is_rehoming: Boolean(formData.isRehoming),
    rehoming_reason: formData.isRehoming ? formData.rehomingReason || "" : "",
    // Only species that need one ask for it; the server ignores it for the rest.
    permit_number: (formData.permitNumber || "").trim(),
  };
}

function buildEquipmentFields(formData) {
  return { category: formData.equipmentCategory, condition: Number(formData.condition) };
}

// The listing fields the editor writes, in API names, for both create (POST) and edit (PATCH).
// `image`/`gallery` are read-only on the API (photos go through saveListingPhotos), and contact
// details come from the seller's account, so neither is sent.
function buildListingPayload(formData) {
  return {
    title: formData.title.trim(),
    description: formData.description.trim(),
    // A rehoming is free (the server stores 0 and refuses any other price); a clutch listing's price is worked out from its animals.
    ...(formData.category === "live_animal" && formData.isClutch && !formData.isRehoming ? {} : {
      price: formData.price === "" || (formData.category === "live_animal" && formData.isRehoming) ? null : Number(formData.price),
    }),
    location: getLocationCode(formData.location) || formData.location,
    shipping_methods: formData.shippingMethods,
    // A rehoming is free, so there's nothing to swap for.
    open_to_trades: Boolean(formData.openToTrades) && !(formData.category === "live_animal" && formData.isRehoming),
    trade_wants: formData.openToTrades ? (formData.tradeWants || "").trim() : "",
    ...(formData.category === "live_animal" ? buildLiveAnimalFields(formData) : buildEquipmentFields(formData)),
    // The seller said it isn't a repost of one of their listings (see DuplicateNotice).
    ...(formData.confirmNotDuplicate ? { confirm_not_duplicate: true } : {}),
  };
}

// The editor's categories are "live_animal" and "enclosure" (every kind of equipment).
function editorEndpoint(formData, id) {
  return listingEndpoint(formData.category === "live_animal" ? "live_animal" : "equipment", id);
}

export async function createListing(formData) {
  return requestWithAuth(editorEndpoint(formData), {
    method: "POST",
    body: JSON.stringify(buildListingPayload(formData)),
  });
}

export async function updateListing(id, formData) {
  return requestWithAuth(editorEndpoint(formData, id), {
    method: "PATCH",
    body: JSON.stringify(buildListingPayload(formData)),
  });
}

// Sets a listing's photos to `items`, cover first: { url } keeps one of its current photos, { file }
// uploads a new one. Current photos left out are removed (see ListingPhotoUploadSerializer).
export async function saveListingPhotos(id, category, items, { confirmNotDuplicate = false } = {}) {
  const body = new FormData();
  if (confirmNotDuplicate) body.append("confirm_not_duplicate", "true");
  let uploads = 0;
  const order = items.map((item) => {
    if (item.url) return item.url;
    body.append("photos", item.file);
    uploads += 1;
    return `new:${uploads - 1}`;
  });
  body.append("order", JSON.stringify(order));
  return requestWithAuth(`${listingEndpoint(category, id)}photos/`, { method: "POST", body });
}

// The cover photo as the share image draws it: through the API when it's one of ours, so the canvas
// may read it; a linked photo (seeded listings) is loaded from where it is.
export function sharePhotoUrl(listing, category = "live_animal") {
  const photo = listing.image || "";
  if (photo && !photo.includes("/media/")) return photo;
  return `${API_URL}${listingEndpoint(category, listing.id)}share-photo/`;
}

// status: "available", "reserved" or "sold" (sold listings leave the marketplace but keep their page).
export async function updateListingStatus(id, category, status) {
  return requestWithAuth(listingEndpoint(category, id), { method: "PATCH", body: JSON.stringify({ status }) });
}

// Changes one animal's status in a clutch listing. The API replaces the whole clutch, so every animal
// is sent back as it is (`animals` are the listing's normalized `clutch`). Returns the updated listing.
export async function updateClutchAnimalStatus(id, animals, animalId, status) {
  const clutch = animals.map((animal) => ({
    id: animal.id,
    label: animal.label,
    sex: animal.sex,
    genetics: animal.genetics,
    price: animal.price,
    status: animal.id === animalId ? status : animal.status,
  }));
  const item = await requestWithAuth(listingEndpoint("live_animal", id), { method: "PATCH", body: JSON.stringify({ clutch }) });
  return normalizeListing(item);
}

export async function deleteListing(id, category) {
  return requestWithAuth(listingEndpoint(category, id), { method: "DELETE" });
}

export async function getRawListing(id, category) {
  return requestWithAuth(listingEndpoint(category, id), { method: "GET" });
}

export async function getMyListings() {
  const [liveAnimals, equipment] = await Promise.all([
    requestAllPages("/posts/live-animals/mine/", requestWithAuthGet),
    requestAllPages("/posts/equipment/mine/", requestWithAuthGet),
  ]);
  const liveResults = liveAnimals.map((item) => ({ ...item, category: "live_animal" }));
  const equipmentResults = equipment.map((item) => ({ ...item, category: "equipment" }));
  return [...liveResults, ...equipmentResults].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

// Marketplace sidebar state → query params understood by backend/post/filters.py. Only the filters
// that exist for the chosen category are sent; the others keep their values for switching back.
function buildListingParams({ category = "live_animal", search = "", tags = [], filters = {}, seller = null, staffPick = false, rehoming = false }) {
  const params = new URLSearchParams();
  const set = (key, value) => {
    if (value !== "" && value != null) params.set(key, value);
  };
  set("seller", seller);
  if (staffPick) params.set("staff_pick", "true");
  // Only free adoptions (the rehoming section).
  if (rehoming && category !== "equipment") params.set("rehoming", "true");
  const setList = (key, values) => {
    if (values?.length) params.set(key, values.join(","));
  };
  const setIncludeExclude = (key, values, include) => setList(include === false ? `${key}_exclude` : key, values);

  const ranges = [
    ["price", filters.minPrice, filters.maxPrice],
    ["posted_days", filters.minPostedDays, filters.maxPostedDays],
  ];
  set("search", search.trim());
  setIncludeExclude("location", filters.locations?.map(getLocationCode), filters.includeLocations);
  setIncludeExclude("shipping", filters.shippingMethods, filters.includeShipping);

  if (category === "equipment") {
    setList("category", filters.equipmentTypes);
    setList("condition", filters.conditions);
  } else {
    // Species and morph tags from the header only mean something for animals.
    // The header's species tag and the sidebar's species filter both narrow by species (any of them).
    const speciesNames = [tags.find((tag) => tag.type === "species")?.value, ...(filters.species || [])].filter(Boolean);
    setList("species_name", [...new Set(speciesNames)]);
    setList("genes", tags.filter((tag) => tag.type === "morph").map((tag) => tag.value));
    setList("sex", filters.sex);
    setIncludeExclude("life_stage", filters.lifeStages, filters.includeLifeStages);
    setIncludeExclude("diets", filters.diets, filters.includeDiets);
    ranges.push(
      ["size", filters.minSize, filters.maxSize],
      ["weight", filters.minWeight, filters.maxWeight],
      ["age", filters.minAgeYears, filters.maxAgeYears],
    );
  }
  ranges.forEach(([key, min, max]) => {
    set(`${key}_min`, min);
    set(`${key}_max`, max);
  });
  return params;
}

// The listing API query for the marketplace's current search and filters (what a saved search stores).
export function listingQueryString(query) {
  return buildListingParams(query).toString();
}

// The reverse of buildListingParams: a stored query string (a saved search) → the marketplace's
// search text, header tags and sidebar filters, so the search can be opened and edited. Only the
// filters present in the query are returned; the caller fills in the rest.
const RANGE_FILTERS = [
  ["price", "minPrice", "maxPrice"],
  ["posted_days", "minPostedDays", "maxPostedDays"],
  ["size", "minSize", "maxSize"],
  ["weight", "minWeight", "maxWeight"],
  ["age", "minAgeYears", "maxAgeYears"],
];
const LIST_FILTERS = [
  ["sex", "sex"],
  ["category", "equipmentTypes"],
  ["condition", "conditions"],
];
const INCLUDE_EXCLUDE_FILTERS = [
  ["location", "locations", "includeLocations", getLocationKey],
  ["shipping", "shippingMethods", "includeShipping"],
  ["life_stage", "lifeStages", "includeLifeStages"],
  ["diets", "diets", "includeDiets"],
];

export function parseListingQuery(queryString) {
  const params = new URLSearchParams(queryString);
  const list = (key) => (params.get(key) || "").split(",").filter(Boolean);
  const filters = {};
  RANGE_FILTERS.forEach(([key, minName, maxName]) => {
    if (params.has(`${key}_min`)) filters[minName] = params.get(`${key}_min`);
    if (params.has(`${key}_max`)) filters[maxName] = params.get(`${key}_max`);
  });
  LIST_FILTERS.forEach(([key, name]) => {
    if (params.has(key)) filters[name] = list(key);
  });
  INCLUDE_EXCLUDE_FILTERS.forEach(([key, name, includeName, toUiValue = (value) => value]) => {
    const exclude = params.has(`${key}_exclude`);
    if (!exclude && !params.has(key)) return;
    filters[name] = list(exclude ? `${key}_exclude` : key).map(toUiValue).filter(Boolean);
    filters[includeName] = !exclude;
  });
  // One species opens as the header tag (as the header saves it); several go to the sidebar filter.
  const speciesNames = list("species_name");
  const species = speciesNames.length === 1 ? speciesNames[0] : null;
  if (speciesNames.length > 1) filters.species = speciesNames;
  return {
    search: params.get("search") || "",
    tags: [
      ...(species ? [{ type: "species", value: species }] : []),
      ...list("genes").map((value) => ({ type: "morph", value })),
    ],
    filters,
  };
}

// The signed-in user's saved searches ({ id, name, query, createdAt }), newest first.
export async function getSavedSearches() {
  const payload = await requestWithAuth("/posts/saved-searches/", { method: "GET" });
  return payload.results.map((item) => ({ id: item.id, name: item.name, query: item.query, createdAt: new Date(item.created_at) }));
}

// Saves a search so the user is emailed about new matches; name defaults to the search text.
export async function createSavedSearch(query, name = "") {
  return requestWithAuth("/posts/saved-searches/", { method: "POST", body: JSON.stringify({ query, name }) });
}

// Renames a saved search and/or replaces its query (`changes`: { name?, query? }).
export async function updateSavedSearch(id, changes) {
  return requestWithAuth(`/posts/saved-searches/${id}/`, { method: "PATCH", body: JSON.stringify(changes) });
}

export async function deleteSavedSearch(id) {
  return requestWithAuth(`/posts/saved-searches/${id}/`, { method: "DELETE" });
}

// One page of listings (live animals or equipment, per query.category) matching the query, plus the
// total match count.
export async function getListingsPage({ page = 1, ordering = "", ...query } = {}) {
  const isEquipment = query.category === "equipment";
  const params = buildListingParams(query);
  // The sort order isn't part of a saved search, so it's added here rather than in buildListingParams.
  if (ordering) params.set("ordering", ordering);
  params.set("page", page);
  const payload = await readListings(`${listingEndpoint(isEquipment ? "equipment" : "live_animal")}?${params}`);
  return {
    results: payload.results.map(isEquipment ? normalizeEquipment : normalizeListing),
    count: payload.count,
    hasMore: Boolean(payload.next),
  };
}

// A seller's public profile (/api/v1/sellers/<id>/): name, badges, rating, bio, listing counts, and
// their shop page (banner, story, breeding animals).
export async function getSellerProfile(id) {
  return normalizeSellerProfile(await readSellerProfile(`/sellers/${id}/`));
}

// The same, found by username for short shop links (/@name). A name the seller recently gave up still
// finds them; the result's `username` is their current one.
export async function getSellerProfileByUsername(username) {
  return normalizeSellerProfile(await readSellerProfile(`/sellers/by-username/${encodeURIComponent(username)}/`));
}

// Sent with the viewer's token when signed in, so can_review / my_review / is_own are theirs.
function readSellerProfile(path) {
  return isLoggedIn() ? requestWithAuth(path, { method: "GET" }) : request(path);
}

export function normalizeBreedingAnimal(animal) {
  return {
    id: animal.id,
    name: animal.name,
    species: animal.species || "",
    morph: animal.morph || "",
    sex: animal.sex || "unknown",
    note: animal.note || "",
    photoUrl: animal.photo_url || "",
  };
}

function normalizeSellerProfile(profile) {
  const shop = profile.shop || {};
  return {
    id: profile.id,
    username: profile.username,
    displayName: profile.display_name,
    isCommercial: profile.is_commercial,
    verified: profile.verified_seller,
    rating: profile.seller_rating,
    totalReviews: profile.total_reviews,
    // Auction wins they didn't pay for, as reported by sellers (a count only).
    biddingStrikes: profile.bidding_strikes || 0,
    bio: profile.bio || "",
    memberSince: new Date(profile.member_since),
    liveAnimalCount: profile.live_animal_count,
    equipmentCount: profile.equipment_count,
    canReview: Boolean(profile.can_review),
    myReview: profile.my_review ? normalizeReview(profile.my_review) : null,
    followerCount: profile.follower_count || 0,
    isFollowing: Boolean(profile.is_following),
    isOwn: Boolean(profile.is_own),
    bannerUrl: shop.banner_url || "",
    story: shop.story || "",
    breedingAnimals: (shop.breeding_animals || []).map(normalizeBreedingAnimal),
    away: profile.away || null,
  };
}

function normalizeReview(review) {
  return {
    id: review.id,
    reviewer: review.reviewer,
    rating: review.rating,
    comment: review.comment || "",
    createdAt: new Date(review.created_at),
    isMine: Boolean(review.is_mine),
  };
}

// One page of a seller's reviews, newest first.
export async function getSellerReviews(sellerId, page = 1) {
  const path = `/sellers/${sellerId}/reviews/?page=${page}`;
  const payload = isLoggedIn() ? await requestWithAuth(path, { method: "GET" }) : await request(path);
  return { results: payload.results.map(normalizeReview), count: payload.count, hasMore: Boolean(payload.next) };
}

// Write or update the signed-in user's review of a seller.
export async function saveSellerReview(sellerId, rating, comment) {
  return normalizeReview(await requestWithAuth(`/sellers/${sellerId}/reviews/`, {
    method: "POST",
    body: JSON.stringify({ rating, comment }),
  }));
}

export async function deleteSellerReview(sellerId) {
  return requestWithAuth(`/sellers/${sellerId}/reviews/`, { method: "DELETE" });
}

// Where a seller's name links to.
export function sellerPagePath(sellerId) {
  return `/sellers/${sellerId}`;
}

// Save (on = true) or unsave a listing for the signed-in user. Returns the new state.
export async function setFavorite(id, category, on) {
  const result = await requestWithAuth(`${listingEndpoint(category, id)}favorite/`, { method: on ? "POST" : "DELETE" });
  return Boolean(result?.is_favorite);
}

// One page of the signed-in user's saved animals, most recently saved first.
export async function getFavoritesPage(page = 1) {
  const payload = await requestWithAuth(`/posts/live-animals/favorites/?page=${page}`, { method: "GET" });
  return { results: payload.results.map(normalizeListing), count: payload.count, hasMore: Boolean(payload.next) };
}

// `category` is "live_animal" (default) or "equipment" in the functions below.
export async function getListing(id, category = "live_animal") {
  const item = await readListings(listingEndpoint(category, id));
  return category === "equipment" ? normalizeEquipment(item) : normalizeListing(item);
}

// A few published listings like this one (same species or equipment type), for the listing page.
export async function getSimilarListings(id, category = "live_animal") {
  const items = await readListings(`${listingEndpoint(category, id)}similar/`);
  return items.map(category === "equipment" ? normalizeEquipment : normalizeListing);
}

// What "Contact seller" would send: the signed-in user's own contact details ({contact, already_sent, wants_video}).
// The seller's details are never returned; the seller gets in touch with the buyer.
export async function getContactPreview(id, category = "live_animal") {
  return requestWithAuth(`${listingEndpoint(category, id)}contact/`, { method: "GET" });
}

// `wantsVideo` asks the seller for a feeding video, which they send over LINE or another app: videos
// aren't uploaded to the site. `message` is an optional note only the seller reads (no contact
// details: the server refuses them, since the buyer's details already go with the inquiry).
export async function requestSellerContact(id, category = "live_animal", { wantsVideo = false, message = "" } = {}) {
  const body = { wants_video: wantsVideo };
  if (message) body.message = message;
  return requestWithAuth(`${listingEndpoint(category, id)}contact/`, { method: "POST", body: JSON.stringify(body) });
}

// "Message seller on LINE": the seller's LINE link, for signed-in buyers only (rate-limited server-side).
export async function openLineChat(id, category = "live_animal") {
  const { line_url: lineUrl } = await requestWithAuth(`${listingEndpoint(category, id)}line-chat/`, { method: "POST" });
  return lineUrl;
}

export async function reportListing(id, category = "live_animal", { reason = "other", details = "" } = {}) {
  return requestWithAuth(`${listingEndpoint(category, id)}report/`, { method: "POST", body: JSON.stringify({ reason, details }) });
}

// Where a listing's public page is: animals at /posts/:id, equipment at /equipment/:id.
export function listingPagePath(id, category = "live_animal") {
  return category === "equipment" ? `/equipment/${id}` : `/posts/${id}`;
}

// --- Inquiries (contact requests) ----------------------------------------------------------------

function normalizeInquiry(item) {
  return {
    id: item.id,
    role: item.role,
    listing: item.listing,
    listingPath: `${item.listing.category === "equipment" ? "/equipment" : "/posts"}/${item.listing.id}`,
    seller: { id: item.seller.id, displayName: item.seller.display_name },
    // Only on inquiries the viewer received: the details the buyer chose to send them.
    buyer: item.buyer,
    createdAt: new Date(item.created_at),
    repliedAt: item.replied_at ? new Date(item.replied_at) : null,
    wantsVideo: Boolean(item.wants_video),
    message: item.message || "",
  };
}

// One page of the signed-in user's inquiries, newest first; `role` is "buyer" (sent), "seller"
// (received) or "" (both).
export async function getInquiriesPage({ role = "", page = 1 } = {}) {
  const params = new URLSearchParams({ page });
  if (role) params.set("role", role);
  const payload = await requestWithAuth(`/posts/inquiries/?${params}`, { method: "GET" });
  return { results: payload.results.map(normalizeInquiry), count: payload.count, hasMore: Boolean(payload.next) };
}

// Seller: they've been in touch. The buyer sees it on their own Inquiries page (nothing is emailed).
export async function markInquiryReplied(id) {
  return normalizeInquiry(await requestWithAuth(`/posts/inquiries/${id}/replied/`, { method: "POST" }));
}

// How many received inquiries the seller hasn't marked replied yet, for the account menu.
export async function getWaitingInquiryCount() {
  const payload = await requestWithAuth("/posts/inquiries/waiting/", { method: "GET" });
  return payload.count;
}

// How many listings each sidebar option would show for the current search and filters
// (`<type>/facets/`). Location codes come back as the UI's location keys; species by catalog name.
export async function getListingFacets(query) {
  const isEquipment = query.category === "equipment";
  const params = buildListingParams(query);
  const payload = await request(`${listingEndpoint(isEquipment ? "equipment" : "live_animal")}facets/?${params}`);
  const location = {};
  Object.entries(payload.location || {}).forEach(([code, count]) => {
    const key = getLocationKey(code);
    if (key) location[key] = (location[key] || 0) + count;
  });
  return { ...payload, location };
}

// Type-ahead for the header search box: { species: [{ id, name, matched }], genes: [{ name, matched }],
// didYouMean } (backend/post/search.py).
export async function getSearchSuggestions(text) {
  const payload = await request(`/posts/search-suggestions/?q=${encodeURIComponent(text)}`);
  return { species: payload.species || [], genes: payload.genes || [], didYouMean: payload.did_you_mean || null };
}
