import { authFetch, isLoggedIn } from "./authApi";
import { API_URL, apiFetch, requestFailedMessage } from "./http";

// Newcomer and keeper features: the species keeping profiles (quiz, setup cost), lost and found,
// boarding, feeder repeat orders and expo pickups. Responses come back with camelCase keys.

const camel = (key) => key.replace(/_([a-z0-9])/g, (_match, letter) => letter.toUpperCase());

export function camelize(value) {
  if (Array.isArray(value)) return value.map(camelize);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [camel(key), camelize(item)]));
  }
  return value;
}

async function publicGet(path) {
  const response = await apiFetch(`${API_URL}${path}`, { method: "GET" });
  if (!response.ok) {
    const error = new Error(requestFailedMessage(response.status));
    error.status = response.status;
    throw error;
  }
  return response.json();
}

// Signed-in readers get their own flags (is_mine, my_reply); a dead token falls back to anonymous.
async function read(path) {
  if (!isLoggedIn()) return camelize(await publicGet(path));
  try {
    return camelize(await authFetch(path, { method: "GET" }));
  } catch (error) {
    if (error.status === 401) return camelize(await publicGet(path));
    throw error;
  }
}

const send = async (path, method, body) => camelize(await authFetch(path, {
  method,
  ...(body === undefined ? {} : { body: body instanceof FormData ? body : JSON.stringify(body) }),
}));

const query = (params) => {
  const search = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== "" && value != null));
  const text = search.toString();
  return text ? `?${text}` : "";
};

// --- Keeping profiles and the "Which reptile suits me?" quiz
export const getKeepingProfiles = () => read("/keeping/profiles/");
export const getKeepingProfile = (speciesId) => read(`/keeping/profiles/${speciesId}/`);
export async function takeQuiz(answers) {
  const response = await apiFetch(`${API_URL}/keeping/quiz/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(answers),
  });
  if (!response.ok) throw new Error(requestFailedMessage(response.status));
  return camelize(await response.json());
}

// --- Lost and found
export const getLostFoundPage = ({ page = 1, kind = "", city = "" } = {}) => read(`/lost-found/${query({ page, kind, city })}`);
export const getLostFound = (id) => read(`/lost-found/${id}/`);
export const getMyLostFound = () => send("/lost-found/mine/", "GET");
export const createLostFound = (values) => send("/lost-found/", "POST", lostFoundPayload(values));
export const updateLostFound = (id, values) => send(`/lost-found/${id}/`, "PATCH", values);
export const deleteLostFound = (id) => authFetch(`/lost-found/${id}/`, { method: "DELETE" });
export const getLostFoundReplies = (id) => send(`/lost-found/${id}/replies/`, "GET");
export const replyLostFound = (id, message) => send(`/lost-found/${id}/replies/`, "POST", { message: message.trim() });
export const shareLostFoundContact = (id, replyId) => send(`/lost-found/${id}/replies/${replyId}/share/`, "POST");
export const reportLostFound = (id, { reason, details }) => send(`/lost-found/${id}/report/`, "POST", { reason, details });
export function setLostFoundPhoto(id, file) {
  const body = new FormData();
  body.append("photo", file);
  return send(`/lost-found/${id}/photo/`, "POST", body);
}
export const getLostFoundWatches = () => send("/lost-found-watches/", "GET");
export const setLostFoundWatches = (cities) => send("/lost-found-watches/", "PUT", { cities });

export function lostFoundPayload(values) {
  return {
    kind: values.kind,
    species: values.species || null,
    animal: values.animal.trim(),
    description: values.description.trim(),
    city: values.city,
    area: values.area.trim(),
    happened_on: values.happenedOn,
  };
}

// --- Boarding
export const getBoardingOffers = ({ page = 1, city = "", group = "" } = {}) => read(`/boarding-offers/${query({ page, city, group })}`);
export const getBoardingOffer = (id) => read(`/boarding-offers/${id}/`);
export const getMyBoardingOffer = () => send("/boarding-offers/mine/", "GET");
export const saveBoardingOffer = (id, values) => send(id ? `/boarding-offers/${id}/` : "/boarding-offers/", id ? "PATCH" : "POST", {
  city: values.city,
  area: values.area.trim(),
  animal_groups: values.animalGroups,
  care_at: values.careAt,
  price_note: values.priceNote.trim(),
  max_animals: Number(values.maxAnimals) || 1,
  description: values.description.trim(),
  is_active: values.isActive,
});
export const reportBoardingOffer = (id, { reason, details }) => send(`/boarding-offers/${id}/report/`, "POST", { reason, details });
export const getBoardingRequests = () => send("/boarding-requests/", "GET");
export const askForBoarding = (offerId, values) => send("/boarding-requests/", "POST", {
  offer: offerId,
  animals: values.animals.trim(),
  start_date: values.startDate,
  end_date: values.endDate,
  message: values.message.trim(),
});
export const answerBoardingRequest = (id, action) => send(`/boarding-requests/${id}/${action}/`, "POST");

// --- Feeder repeat orders
export const getRepeatOrders = () => send("/repeat-orders/", "GET");
export const createRepeatOrder = ({ listing, quantity, everyDays, nextDue, note = "" }) => send("/repeat-orders/", "POST", {
  listing, quantity: quantity.trim(), every_days: Number(everyDays), next_due: nextDue, note: note.trim(),
});
export const moveRepeatOrder = (id, action) => send(`/repeat-orders/${id}/${action}/`, "POST");

// --- Expo pickups
export const getExpoPickups = ({ expo = "", listingType = "", listingId = "", mine = false } = {}) =>
  read(`/expo-pickups/${query({ expo, listing_type: listingType, listing_id: listingId, mine: mine ? "1" : "" })}`);
export const addExpoPickup = ({ expo, listingType, listingId }) =>
  send("/expo-pickups/", "POST", { expo, listing_type: listingType, listing_id: listingId });
export const removeExpoPickup = (id) => authFetch(`/expo-pickups/${id}/`, { method: "DELETE" });

// --- Passport family tree and pairing check
export const getFamilyTree = (code) => read(`/passports/${encodeURIComponent(code.toUpperCase())}/family/`);
export const checkRelatedness = (a, b) => send(`/passports/relatedness/${query({ a, b })}`, "GET");

// The keeper's reminder rhythm for one animal (days, or null for no reminder).
export const setPassportReminders = (code, { feedEveryDays, weighEveryDays }) =>
  authFetch(`/passports/${encodeURIComponent(code)}/`, {
    method: "PATCH",
    body: JSON.stringify({ feed_every_days: feedEveryDays || null, weigh_every_days: weighEveryDays || null }),
  });
