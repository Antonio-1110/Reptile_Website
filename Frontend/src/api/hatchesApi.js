import { authFetch, isLoggedIn } from "./authApi";
import { API_URL, apiFetch, requestFailedMessage } from "./http";

// Hatch waitlists: breeders' planned pairings that buyers queue for (backend/hatches).

async function publicGet(path) {
  const response = await apiFetch(`${API_URL}${path}`, { method: "GET" });
  if (!response.ok) {
    const error = new Error(requestFailedMessage(response.status));
    error.status = response.status;
    throw error;
  }
  return response.json();
}

// Signed-in readers get their own place in line (my_spot, is_mine); a dead token falls back to anonymous.
async function readWithViewer(path) {
  if (!isLoggedIn()) return publicGet(path);
  try {
    return await authFetch(path, { method: "GET" });
  } catch (error) {
    if (error.status === 401) return publicGet(path);
    throw error;
  }
}

function normalizeSpot(spot) {
  if (!spot) return null;
  return {
    status: spot.status,
    position: spot.position,
    note: spot.note || "",
    offerMessage: spot.offer_message || "",
    listing: spot.listing,
    joinedAt: spot.joined_at,
  };
}

export function normalizePlan(plan) {
  return {
    id: plan.id,
    title: plan.title,
    speciesId: plan.species,
    speciesName: plan.species_name || "",
    female: plan.female,
    male: plan.male,
    description: plan.description || "",
    expectedHatch: plan.expected_hatch,
    priceFrom: plan.price_from,
    priceTo: plan.price_to,
    location: plan.location,
    maxSpots: plan.max_spots,
    status: plan.status,
    breeder: plan.breeder,
    breederId: plan.breeder_id,
    queueCount: plan.queue_count || 0,
    isMine: Boolean(plan.is_mine),
    mySpot: normalizeSpot(plan.my_spot),
    createdAt: plan.created_at,
  };
}

export async function getHatchPlansPage({ page = 1, species = "", breeder = "" } = {}) {
  const params = new URLSearchParams({ page });
  if (species) params.set("species", species);
  if (breeder) params.set("breeder", breeder);
  const payload = await readWithViewer(`/hatch-plans/?${params}`);
  return { ...payload, results: payload.results.map(normalizePlan) };
}

export async function getMyHatchPlans() {
  return (await authFetch("/hatch-plans/mine/", { method: "GET" })).map(normalizePlan);
}

export async function getJoinedHatchPlans() {
  return (await authFetch("/hatch-plans/joined/", { method: "GET" })).map(normalizePlan);
}

export async function getHatchPlan(id) {
  return normalizePlan(await readWithViewer(`/hatch-plans/${id}/`));
}

const blankToNull = (value) => (value === "" || value == null ? null : value);

export async function createHatchPlan(values) {
  const body = {
    title: values.title,
    species: blankToNull(values.species),
    female: values.female,
    male: values.male,
    description: values.description,
    // A month input gives "2027-05"; the API stores the month's first day.
    expected_hatch: values.expectedHatch ? `${values.expectedHatch}-01` : null,
    price_from: blankToNull(values.priceFrom),
    price_to: blankToNull(values.priceTo),
    max_spots: blankToNull(values.maxSpots),
    location: values.location,
  };
  return normalizePlan(await authFetch("/hatch-plans/", { method: "POST", body: JSON.stringify(body) }));
}

export async function setHatchPlanStatus(id, status) {
  return normalizePlan(await authFetch(`/hatch-plans/${id}/`, { method: "PATCH", body: JSON.stringify({ status }) }));
}

export function deleteHatchPlan(id) {
  return authFetch(`/hatch-plans/${id}/`, { method: "DELETE" });
}

export async function joinWaitlist(id, note) {
  return normalizePlan(await authFetch(`/hatch-plans/${id}/waitlist/`, { method: "POST", body: JSON.stringify({ note }) }));
}

export function leaveWaitlist(id) {
  return authFetch(`/hatch-plans/${id}/waitlist/`, { method: "DELETE" });
}

export function getWaitlist(id) {
  return authFetch(`/hatch-plans/${id}/waitlist/`, { method: "GET" });
}

export function offerSpot(spotId, { message, listingId }) {
  return authFetch(`/waitlist-spots/${spotId}/offer/`, {
    method: "POST",
    body: JSON.stringify({ message, listing_id: listingId ? Number(listingId) : null }),
  });
}

export function removeSpot(spotId) {
  return authFetch(`/waitlist-spots/${spotId}/remove/`, { method: "POST" });
}
