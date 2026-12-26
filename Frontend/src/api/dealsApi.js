import { authFetch, isLoggedIn } from "./authApi";
import { API_URL, apiFetch, requestFailedMessage } from "./http";

// Offers, deals (reservations through to the hand-over), public questions and buyer reviews
// (backend `deals` app). Responses keep the API's snake_case names; the pages read them as they are.
// Contact details only ever come back on a deal the viewer is part of (`counterpart.contact`).

const json = (body) => ({ method: "POST", body: JSON.stringify(body) });

// Fired after an offer or deal changes, so the account menu's badge updates at once.
export const DEALS_CHANGED = "reptilian:deals-changed";
const changed = (result) => {
  window.dispatchEvent(new Event(DEALS_CHANGED));
  return result;
};

async function publicGet(path) {
  const response = await apiFetch(`${API_URL}${path}`, { method: "GET" });
  if (!response.ok) {
    const error = new Error(requestFailedMessage(response.status));
    error.status = response.status;
    throw error;
  }
  return response.json();
}

// Signed in, the viewer also sees their own waiting questions (or, as the seller, every question).
async function readWithViewer(path) {
  if (!isLoggedIn()) return publicGet(path);
  try {
    return await authFetch(path, { method: "GET" });
  } catch (error) {
    if (error.status === 401) return publicGet(path);
    throw error;
  }
}

// --- Offers
export const getOffers = ({ role = "", status = "" } = {}) => {
  const query = new URLSearchParams({ ...(role ? { role } : {}), ...(status ? { status } : {}) }).toString();
  return authFetch(`/offers/${query ? `?${query}` : ""}`, { method: "GET" });
};

export const makeOffer = ({ listingType, listingId, clutchAnimal = null, kind = "price", amount = null, swapDescription = "", message = "", pickupExpo = null }) =>
  authFetch("/offers/", json({
    listing_type: listingType,
    listing_id: listingId,
    clutch_animal: clutchAnimal,
    kind,
    amount: amount === "" ? null : amount,
    swap_description: swapDescription.trim(),
    message: message.trim(),
    pickup_expo: pickupExpo,
  })).then(changed);

export const answerOffer = (id, action, { amount = null, message = "" } = {}) =>
  authFetch(`/offers/${id}/${action}/`, json({ amount: amount === "" ? null : amount, message: message.trim() })).then(changed);

// --- Deals
export const getDeals = () => authFetch("/deals/", { method: "GET" });
export const getDeal = (id) => authFetch(`/deals/${id}/`, { method: "GET" });
export const getDealSummary = () => authFetch("/deals/summary/", { method: "GET" });
export const reserveForInquiry = ({ inquiry, clutchAnimal = null, price = null }) =>
  authFetch("/deals/", json({ inquiry, clutch_animal: clutchAnimal, price: price === "" ? null : price })).then(changed);
export const extendDeal = (id) => authFetch(`/deals/${id}/extend/`, { method: "POST" }).then(changed);
export const cancelDeal = (id, reason, note = "") =>
  authFetch(`/deals/${id}/cancel/`, json({ cancel_reason: reason, cancel_note: note.trim() })).then(changed);
export const proposeMeetup = (id, { place = "", at, expo = null }) =>
  authFetch(`/deals/${id}/meetup/`, json({ meetup_place: place.trim(), meetup_at: at, meetup_expo: expo || null }));
export const confirmMeetup = (id) => authFetch(`/deals/${id}/meetup/confirm/`, { method: "POST" });
export const setGuarantee = (id, days, terms = "") =>
  authFetch(`/deals/${id}/guarantee/`, json({ health_guarantee_days: Number(days), guarantee_terms: terms.trim() }));
export const confirmHandover = (id, checks, note = "") =>
  authFetch(`/deals/${id}/handover/`, json({ checks, note: note.trim() })).then(changed);
export const saveCareNotes = (id, text) =>
  authFetch(`/deals/${id}/care-notes/`, { method: "PATCH", body: JSON.stringify({ care_notes: text }) });
export const getDealMessages = (id) => authFetch(`/deals/${id}/messages/`, { method: "GET" });
export const sendDealMessage = (id, text) => authFetch(`/deals/${id}/messages/`, json({ text: text.trim() }));

// --- Public questions
export const getQuestions = (listingType, listingId) =>
  readWithViewer(`/questions/?listing_type=${listingType}&listing_id=${listingId}`);
export const askQuestion = (listingType, listingId, question) =>
  authFetch("/questions/", json({ listing_type: listingType, listing_id: listingId, question: question.trim() }));
export const answerQuestion = (id, answer) => authFetch(`/questions/${id}/answer/`, json({ answer: answer.trim() }));
export const hideQuestion = (id, hidden) => authFetch(`/questions/${id}/hide/`, json({ hidden }));
export const deleteQuestion = (id) => authFetch(`/questions/${id}/`, { method: "DELETE" });

// --- Buyer reviews (sellers rating buyers)
export const getBuyerReviews = (buyerId) => readWithViewer(`/buyers/${buyerId}/reviews/`);
export const saveBuyerReview = (buyerId, { rating, comment = "", noShow = false }) =>
  authFetch(`/buyers/${buyerId}/reviews/`, json({ rating, comment: comment.trim(), no_show: noShow }));
export const deleteBuyerReview = (buyerId) => authFetch(`/buyers/${buyerId}/reviews/`, { method: "DELETE" });
